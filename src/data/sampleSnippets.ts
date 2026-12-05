import { SupportedLanguage } from '../types/codelens';

export interface SampleSnippet {
  id: string;
  label: string;
  language: SupportedLanguage;
  filename: string;
  code: string;
}

export const SAMPLE_SNIPPETS: SampleSnippet[] = [
  {
    id: 'python-user-service',
    label: 'Python · User lookup & config',
    language: 'python',
    filename: 'user_service.py',
    code: `import sqlite3
import yaml

DB_PASSWORD = "dev-admin-password-991"

def get_user_records(username, cache=[]):
    conn = sqlite3.connect("app.db")
    cursor = conn.cursor()
    query = f"SELECT id, email FROM users WHERE username = '{username}'"
    cursor.execute(query)
    rows = cursor.fetchall()
    if rows == None:
        return cache
    cache.extend(rows)
    return cache

def load_settings(raw_yaml):
    try:
        return yaml.load(raw_yaml)
    except:
        return {}
`,
  },
  {
    id: 'ts-profile-renderer',
    label: 'TypeScript · Profile & query handler',
    language: 'typescript',
    filename: 'profileHandler.ts',
    code: `interface UserPayload {
  id: string;
  bioHtml: string;
}

const apiKey = "sk-live-example-token-987654";

export async function loadProfile(db: { query: (sql: string) => Promise<unknown> }, userId: string, rawJson: string) {
  const parsed = JSON.parse(rawJson) as UserPayload;

  const result = await db.query(\`SELECT * FROM profiles WHERE id = '\${userId}'\`);

  const container = document.getElementById("profile-bio");
  if (container && parsed.bioHtml != "") {
    container.innerHTML = parsed.bioHtml;
  }

  try {
    localStorage.setItem("lastProfileId", parsed.id);
  } catch (err) {}

  return result;
}
`,
  },
  {
    id: 'js-checkout-calc',
    label: 'JavaScript · Formula & redirect helper',
    language: 'javascript',
    filename: 'checkoutHelper.js',
    code: `var discountToken = "promo-secret-internal-2026";

function applyDiscount(price, formulaInput) {
  if (price == 0) {
    return 0;
  }
  const computed = eval(formulaInput);
  return price - computed;
}

function redirectAfterPayment(nextUrl) {
  setTimeout("console.log('Redirecting user')", 250);
  window.location.href = nextUrl;
}
`,
  },
];
