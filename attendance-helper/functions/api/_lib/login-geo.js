// 登入國家記錄模組：只記錄 Cloudflare 提供的兩碼國家代碼，不存 IP、使用者 ID 或 email。
// 藉著獨立小表 login_geo 彙整各站登入來源國別，任何異常皆靜默吞掉，絕不影響登入流程。

export const SITE = 'chlife-stat';

const COUNTRY_RE = /^[A-Z]{2}$/;
const IGNORED_COUNTRIES = new Set(['XX', 'T1']);

/**
 * 從請求物件裏取得合法的兩碼大寫國家代碼；若缺少或不合法則回傳 null。
 */
function extractCountry(request) {
  const raw = request?.cf?.country;
  if (typeof raw !== 'string') return null;
  const code = raw.trim().toUpperCase();
  if (!COUNTRY_RE.test(code) || IGNORED_COUNTRIES.has(code)) return null;
  return code;
}

/**
 * 記錄一筆一般登入的國家代碼。
 * env.DB 不存在或資料表尚未建立時皆直接返回，絕不拋出例外影響登入。
 */
export async function recordLoginGeo(request, env, provider) {
  try {
    if (!env?.DB) return;
    const country = extractCountry(request);
    if (!country) return;
    const providerName =
      typeof provider === 'string' && provider.trim() ? provider.trim() : 'unknown';
    await env.DB.prepare(
      'INSERT INTO login_geo (site, provider, country, at) VALUES (?, ?, ?, ?)'
    )
      .bind(SITE, providerName, country, Date.now())
      .run();
  } catch {
    // 吞掉任何資料庫或執行期錯誤（不論發生甚麼狀況都不影響登入結果）
  }
}
