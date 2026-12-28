// 政大學生會 幹部入口：幹部名冊的後端（2026-12-28，帳號改造第 3 步）
// 兩件事：把名冊裡還沒有登入帳號的人「開通」；改名冊狀態並連動登入帳號（第 5 步，2026-12-28 20:40）。
//   - 建立登入帳號（Supabase Auth，信箱已驗證、隨機密碼，本人不會知道密碼）
//   - 在報帳名冊 rb_profiles 加一列（status active、role member），現有的三個後台就認得他
//   - 把登入帳號接回名冊 cadre_directory.user_id
// 開通以後：學校 Google 登入會自動接上這個帳號（信箱相同）；一般信箱的人用「忘記密碼」設密碼。
// 誰能呼叫：和名冊一樣，會長、副會長、名冊管理員（查 rb_profiles 和 cadre_directory，邏輯同資料庫的 cadre_can_manage）。
// 不寄信、不碰領巾（gs.*）、不改任何已經存在的帳號。
import { createClient } from "npm:@supabase/supabase-js@2";

const env = (k: string) => Deno.env.get(k) ?? "";
const db = createClient(env("SUPABASE_URL"), env("SUPABASE_SERVICE_ROLE_KEY"), {
  auth: { persistSession: false, autoRefreshToken: false },
});

const CORS = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
};

class AppError extends Error {
  status: number;
  constructor(message: string, status = 400) { super(message); this.status = status; }
}
const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { ...CORS, "Content-Type": "application/json; charset=utf-8" } });

function randomPassword(): string {
  // 本人不會拿到這組密碼；要用信箱登入的人走「忘記密碼」自己設
  const bytes = crypto.getRandomValues(new Uint8Array(32));
  return Array.from(bytes).map((b) => b.toString(16).padStart(2, "0")).join("");
}

type Caller = { id: string; name: string };

async function requireManager(req: Request): Promise<Caller> {
  const token = (req.headers.get("Authorization") ?? "").replace(/^Bearer\s+/i, "");
  if (!token || token.startsWith("sb_")) throw new AppError("請先登入", 401);
  const { data, error } = await db.auth.getUser(token);
  if (error || !data?.user) throw new AppError("登入已失效，請重新登入", 401);
  const uid = data.user.id;
  const { data: prof } = await db.from("rb_profiles").select("full_name, department, status").eq("id", uid).maybeSingle();
  const { data: dir } = await db.from("cadre_directory").select("full_name, status, is_director_admin").eq("user_id", uid).maybeSingle();
  const ok = (prof && prof.status === "active" && ["會長", "副會長"].includes(prof.department)) ||
    (dir && dir.status === "active" && dir.is_director_admin === true);
  if (!ok) throw new AppError("只有會長、副會長和名冊管理員能開通帳號", 403);
  return { id: uid, name: prof?.full_name ?? dir?.full_name ?? "" };
}

type Row = {
  id: string; user_id: string | null; email: string; full_name: string; department: string; position: string;
  status: string; login_kind: string; external: boolean;
};

async function provisionOne(caller: Caller, row: Row): Promise<{ id: string; ok: boolean; user_id?: string; error?: string; already?: boolean }> {
  if (row.user_id) return { id: row.id, ok: true, user_id: row.user_id, already: true };
  if (row.status === "disabled") return { id: row.id, ok: false, error: "名冊狀態是停用，不開通" };

  // 已經有報帳帳號（信箱相同）就直接接上，不另外建
  const { data: existing } = await db.from("rb_profiles").select("id, status").eq("email", row.email).maybeSingle();
  let userId: string | null = existing?.id ?? null;
  let created = false;

  if (!userId) {
    const { data: u, error } = await db.auth.admin.createUser({
      email: row.email,
      password: randomPassword(),
      email_confirm: true,
      user_metadata: { app: "nccusa-cadre", provisioned_by: caller.id },
    });
    if (error || !u?.user) {
      const m = (error?.message ?? "").toLowerCase();
      if (m.includes("already") || m.includes("registered") || m.includes("exists")) {
        return { id: row.id, ok: false, error: "這個信箱已經有登入帳號，但沒有幹部資料。請把舊帳號處理掉再開通" };
      }
      return { id: row.id, ok: false, error: "建立登入帳號失敗：" + (error?.message ?? "不明原因") };
    }
    userId = u.user.id;
    created = true;

    const { error: pErr } = await db.from("rb_profiles").insert({
      id: userId,
      full_name: row.full_name,
      email: row.email,
      department: row.department,
      position: row.position,
      can_special: row.position === "部長",
      status: "active",
      role: "member",
      approved_by: caller.id,
      approved_at: new Date().toISOString(),
    });
    if (pErr) {
      // 名額已滿、部門與職位不相符之類：把剛建的登入帳號收回，名冊那列維持未開通
      let undone = true;
      try { const { error: delErr } = await db.auth.admin.deleteUser(userId); undone = !delErr; } catch (_) { undone = false; }
      const m = pErr.message ?? "";
      const why = m.includes("名額") || m.includes("部門與職位") ? m : "寫入幹部資料失敗：" + m;
      return { id: row.id, ok: false, error: undone ? why : why + "（登入帳號已建立但收不回來，請告訴 Claude 處理）" };
    }
  }

  const { error: dErr } = await db.from("cadre_directory").update({ user_id: userId, updated_by: caller.id, updated_at: new Date().toISOString() }).eq("id", row.id);
  if (dErr) return { id: row.id, ok: false, user_id: userId, error: "帳號建好了，但名冊沒接上：" + dErr.message };

  await db.from("cadre_directory_log").insert({
    directory_id: row.id, action: "provision", before: null,
    after: { user_id: userId, created_login: created, linked_existing: !created },
    actor: caller.id, actor_name: caller.name,
  });
  await db.from("rb_audit_log").insert({
    actor: caller.id, action: "cadre_provision", entity: "rb_profiles", entity_id: userId,
    detail: { name: row.full_name, email: row.email, department: row.department, position: row.position, created_login: created },
  });
  // 正副會長開通就直接給管理員（第 5 步）
  await db.rpc("cadre_apply_rights", { p_id: row.id });
  return { id: row.id, ok: true, user_id: userId };
}

const BAN_FOREVER = "876000h";

// action: "set_status"，id、status（active／handover／disabled）、reason
// 停用：鎖登入帳號（三個後台一起失效）＋報帳名冊標停用；改回使用中：解鎖＋報帳名冊啟用；交接中：登入照常，管理角色由 cadre_apply_rights 拿掉
async function setStatus(req: Request, body: Record<string, unknown>) {
  const caller = await requireManager(req);
  const id = typeof body.id === "string" ? body.id : "";
  const status = typeof body.status === "string" ? body.status : "";
  const reason = typeof body.reason === "string" ? body.reason.normalize("NFKC").replace(/\s+/g, " ").trim().slice(0, 200) : "";
  if (!["active", "handover", "disabled"].includes(status)) throw new AppError("狀態不對");
  if (/[<>]/.test(reason)) throw new AppError("原因不能包含 < 或 >");
  const { data: row, error } = await db.from("cadre_directory").select("*").eq("id", id).maybeSingle();
  if (error || !row) throw new AppError("找不到這筆名冊", 404);
  if (row.user_id === caller.id && status !== "active") throw new AppError("不能停用自己");
  if (status === "disabled" && !reason) throw new AppError("停用要寫原因");

  const now = new Date().toISOString();
  const { data: updated, error: uErr } = await db.from("cadre_directory").update({
    status,
    disabled_at: status === "disabled" ? now : null,
    disabled_reason: status === "disabled" ? reason : null,
    updated_by: caller.id, updated_at: now,
  }).eq("id", id).select("*").single();
  if (uErr || !updated) throw new AppError("更新名冊失敗：" + (uErr?.message ?? ""), 500);
  await db.from("cadre_directory_log").insert({
    directory_id: id, action: "status", before: row, after: updated, actor: caller.id, actor_name: caller.name,
  });

  const notes: string[] = [];
  if (row.user_id) {
    if (status === "disabled") {
      const { error: bErr } = await db.auth.admin.updateUserById(row.user_id, { ban_duration: BAN_FOREVER });
      if (bErr) notes.push("登入帳號沒有鎖住：" + bErr.message); else notes.push("登入帳號已鎖住");
      const { error: pErr } = await db.from("rb_profiles").update({ status: "disabled", disabled_at: now, disabled_reason: reason }).eq("id", row.user_id).neq("status", "disabled");
      if (pErr) notes.push("報帳名冊沒有標停用：" + pErr.message);
    } else {
      const { error: bErr } = await db.auth.admin.updateUserById(row.user_id, { ban_duration: "none" });
      if (bErr) notes.push("登入帳號沒有解鎖：" + bErr.message); else if (row.status === "disabled") notes.push("登入帳號已解鎖");
      if (row.status === "disabled") {
        const { error: pErr } = await db.from("rb_profiles").update({ status: "active", disabled_at: null, disabled_reason: null, approved_by: caller.id, approved_at: now }).eq("id", row.user_id).eq("status", "disabled");
        if (pErr) notes.push("報帳名冊沒有重新啟用：" + (pErr.message.includes("名額") ? pErr.message : pErr.message));
      }
    }
    await db.from("rb_audit_log").insert({
      actor: caller.id, action: "cadre_status", entity: "rb_profiles", entity_id: row.user_id,
      detail: { name: row.full_name, from: row.status, to: status, reason: reason || null, notes },
    });
    const { data: changes } = await db.rpc("cadre_apply_rights", { p_id: id });
    for (const c of (changes ?? []) as Array<{ system: string; from: string; to: string; note?: string }>) {
      notes.push(c.note ? `${c.system}：${c.note}` : `${c.system}角色 ${c.from} → ${c.to}`);
    }
  }
  const { data: fresh } = await db.rpc("cadre_row_json_by_id", { p_id: id });
  return { ok: true, row: fresh ?? updated, notes };
}

// action: "provision"，ids: 名冊 id 陣列（最多 200）；ids 空的話＝所有還沒開通、狀態不是停用的人
async function provision(req: Request, body: Record<string, unknown>) {
  const caller = await requireManager(req);
  const ids = Array.isArray(body.ids) ? body.ids.filter((x) => typeof x === "string").slice(0, 200) as string[] : [];
  let q = db.from("cadre_directory").select("id, user_id, email, full_name, department, position, status, login_kind, external");
  q = ids.length ? q.in("id", ids) : q.is("user_id", null).neq("status", "disabled");
  const { data: rows, error } = await q;
  if (error) throw new AppError("讀不到名冊：" + error.message, 500);
  const results = [];
  for (const r of (rows ?? []) as Row[]) results.push(await provisionOne(caller, r));
  return {
    ok: results.filter((x) => x.ok && !x.already).length,
    already: results.filter((x) => x.already).length,
    failed: results.filter((x) => !x.ok).length,
    results,
  };
}

Deno.serve(async (req: Request) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: CORS });
  if (req.method !== "POST") return json({ error: "Method not allowed" }, 405);
  try {
    const body = (await req.json().catch(() => ({}))) as Record<string, unknown>;
    switch (String(body.action ?? "")) {
      case "provision": return json(await provision(req, body));
      case "set_status": return json(await setStatus(req, body));
      default: return json({ error: "未知的操作" }, 400);
    }
  } catch (e) {
    if (e instanceof AppError) return json({ error: e.message }, e.status);
    console.error(e);
    return json({ error: "系統發生錯誤，請稍後再試" }, 500);
  }
});
