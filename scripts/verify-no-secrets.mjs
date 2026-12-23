import { execFileSync } from 'node:child_process';
import { readFileSync } from 'node:fs';

const paths = [...new Set(
  execFileSync(
    'git',
    ['ls-files', '--cached', '--others', '--exclude-standard', '-z'],
    { encoding: 'utf8' },
  ).split('\0').filter(Boolean),
)];

const secretPatterns = [
  { name: 'private key', pattern: /-----BEGIN (?:RSA |EC |OPENSSH |DSA )?PRIVATE KEY-----/ },
  { name: 'AWS access key', pattern: /\bAKIA[0-9A-Z]{16}\b/ },
  { name: 'GitHub token', pattern: /\b(?:gh[pousr]_[A-Za-z0-9_]{36,}|github_pat_[A-Za-z0-9_]{20,})\b/ },
  { name: 'Supabase secret key', pattern: /\bsb_secret_[A-Za-z0-9_-]{20,}\b/ },
  { name: 'JWT-shaped credential', pattern: /\beyJ[A-Za-z0-9_-]{20,}\.eyJ[A-Za-z0-9_-]{20,}\.[A-Za-z0-9_-]{20,}\b/ },
  { name: 'Slack token', pattern: /\bxox[baprs]-[A-Za-z0-9-]{20,}\b/ },
];

const credentialAssignment =
  /\b[\w]*(?:SERVICE_ROLE_KEY|ACCESS_TOKEN|DB_PASSWORD|HMAC_SECRET|API_TOKEN|PRIVATE_KEY)[\w]*\s*[:=]\s*(?:"([^"\r\n]*)"|'([^'\r\n]*)'|([^\s#]+))/gi;
const placeholders = /^(?:\$\{\{|your(?:[_-]|$)|change[_-]?me$|placeholder$|example$|<.*>)|^$/i;
const findings = [];

for (const filePath of paths) {
  const contents = readFileSync(filePath);
  if (contents.includes(0)) continue;

  const source = contents.toString('utf8');
  for (const rule of secretPatterns) {
    if (rule.pattern.test(source)) findings.push({ filePath, rule: rule.name });
    rule.pattern.lastIndex = 0;
  }

  credentialAssignment.lastIndex = 0;
  for (const match of source.matchAll(credentialAssignment)) {
    const value = match[1] ?? match[2] ?? match[3] ?? '';
    if (!placeholders.test(value)) {
      findings.push({ filePath, rule: 'credential-like assignment' });
      break;
    }
  }
}

if (findings.length > 0) {
  for (const finding of findings) {
    console.error(`Potential ${finding.rule} in ${finding.filePath}`);
  }
  process.exitCode = 1;
} else {
  console.log(`No secret-like values found in ${paths.length} tracked or non-ignored files.`);
}
