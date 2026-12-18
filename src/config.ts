import path from 'path';
import dotenv from 'dotenv';
import { spawn, spawnSync, SpawnOptions } from 'child_process';
import nodemailer from 'nodemailer';

export const Olympiads = new Set([
  'apio', 'bkoi', 'boi', 'ceoi',
  'coi', 'egoi', 'ejoi', 'gks',
  'inoi', 'ioi', 'ioitc', 'izho',
  'joifr', 'joioc', 'joisc', 'noifinal',
  'noiprelim', 'noiqual', 'noisel', 'poi', 'rmi',
  'roi', 'usacobronze', 'usacogold', 'usacoplatinum',
  'usacosilver', 'zco', 'cnoi', 'coci',
  'iatijr', 'iatisr', 'info1cup', 'spainoi', 'cco'
]);

export const Platforms = new Set([
  'atcoder', 'baekjoon', 'cms', 'codebreaker',
  'codechef', 'codedrills', 'codeforces', 'dmoj',
  'oj.uz', 'qoj.ac', 'szkopuł', 'usaco',
  'eolymp', 'kattis', 'kilonova.ro'
]);

export const HostnameToPlatform: Record<string, string> = {
  'acmicpc.net': 'baekjoon',
  'atcoder.jp': 'atcoder',
  'cms.iarcs.org.in': 'cms',
  'codebreaker.xyz': 'codebreaker',
  'codechef.com': 'codechef',
  'codedrills.io': 'codedrills',
  'codeforces.com': 'codeforces',
  'dmoj.ca': 'dmoj',
  'icpc.codedrills.io': 'codedrills',
  'oj.uz': 'oj.uz',
  'qoj.ac': 'qoj.ac',
  'szkopul.edu.pl': 'szkopuł',
  'usaco.org': 'usaco',
  'eolymp.com': 'eolymp',
  'open.kattis.com': 'kattis',
  'kilonova.ro': 'kilonova.ro'
}

export const root = path.resolve(__dirname, '..');

dotenv.config({ path: path.resolve(root, '.env') });

function validateEnv(key: string, fatal: boolean = true) {
  if (!process.env[key] && fatal) {
    throw new Error(`Environment variable ${key} is not set. You may want to check your .env`);
  }
  return process.env[key] ?? '';
}

export const GithubClientId = validateEnv('GITHUB_CLIENT_ID');
export const GithubClientSecret = validateEnv('GITHUB_CLIENT_SECRET');
export const GoogleClientId = validateEnv('GOOGLE_CLIENT_ID');
export const GoogleClientSecret = validateEnv('GOOGLE_CLIENT_SECRET');
export const DiscordClientId = validateEnv('DISCORD_CLIENT_ID');
export const DiscordClientSecret = validateEnv('DISCORD_CLIENT_SECRET');
export const QojUsername = validateEnv('QOJ_USER');
export const QojPassword = validateEnv('QOJ_PASS');
export const EncryptionKey = Buffer.from(validateEnv('ENCRYPTION_KEY', false), 'hex');
export const GmailUsername = validateEnv('GMAIL_USER', false);
export const GmailPassword = validateEnv('GMAIL_PASS', false);
export const RootUrl = validateEnv('ROOT_URL');

// Command used to run the Python scraper scripts, e.g. ['python3'] or ['py', '-3'].
// PYTHON_BIN in .env overrides the search; otherwise the first working Python 3 wins.
// On Windows, `python3`/`python` may be Microsoft Store stubs, so the version output is checked too.
function findPython(): string[] {
  const configured = validateEnv('PYTHON_BIN', false);
  const candidates = configured ? [configured.split(' ')]
    : process.platform == 'win32' ? [['python3'], ['python'], ['py', '-3']] : [['python3'], ['python']];
  for (const cmd of candidates) {
    const check = spawnSync(cmd[0], [...cmd.slice(1), '--version'], { encoding: 'utf8' });
    const version = `${check.stdout ?? ''}${check.stderr ?? ''}`.match(/Python (3\.\d+(?:\.\d+)?)/);
    if (!check.error && check.status == 0 && version) {
      console.log(`[ok] python runtime: ${cmd.join(' ')} (Python ${version[1]})`);
      return cmd;
    }
  }
  throw new Error(`Python 3 not found (tried: ${candidates.map(c => c.join(' ')).join(', ')}). ` +
    'Install Python 3 and make sure it is on your PATH, or set PYTHON_BIN in your .env (e.g. PYTHON_BIN=py -3 on Windows)');
}

export const Python = findPython();

export function spawnPython(args: string[], options?: SpawnOptions) {
  return spawn(Python[0], [...Python.slice(1), ...args], options);
}

function validatePython() {
  // check deps
  const verify = spawnSync(Python[0], [...Python.slice(1), path.resolve(root, 'src/verify.py')], { encoding: 'utf8' });
  if (verify.error) {
    throw new Error('Failed to run verify.py. Does the file exist?');
  }
  if (verify.status != 0) {
    console.error(verify.stderr);
    throw new Error(`Python dependency check failed. Install the packages for this interpreter with: ${Python.join(' ')} -m pip install bs4 requests cloudscraper`);
  }
  console.log(verify.stdout);
}

validatePython();

type ContextField = {
  key: string;
  label: string;
  type: 'select';
  options: readonly string[];
  optionLabels: readonly string[];
};

type ContextDisplay = {
  label: string;
  negative: string;
  positive: string;
};

type ContestContext = {
  fields: readonly ContextField[];
  display: ContextDisplay;
};

const icoFields = [
  {
    key: 'gender',
    label: 'Gender',
    type: 'select',
    options: ['male', 'female'] as const,
    optionLabels: ['Male', 'Female'] as const
  },
  {
    key: 'grade',
    label: 'Grade',
    type: 'select',
    options: ['12', '11', '10', '9', '8', '7'] as const,
    optionLabels: ['12th or above', '11th', '10th', '9th', '8th', '7th or below'] as const
  }
] as const;

export const contestContexts: Record<string, ContestContext> = {
  zco: {
    fields: icoFields,
    display: {
      label: 'Qualified for INOI',
      negative: 'No',
      positive: 'Yes'
    }
  },
  inoi: {
    fields: icoFields,
    display: {
      label: 'Qualified for IOITC',
      negative: 'No',
      positive: 'Yes'
    }
  }
} as const;

export const mail = {
  transporter: GmailUsername && GmailPassword ? nodemailer.createTransport({
    host: "smtp.gmail.com",
    port: 587,
    secure: false,
    auth: { user: GmailUsername, pass: GmailPassword }
  }) : null,
  async send(opts: nodemailer.SendMailOptions) {
    if (!this.transporter) {
      throw new Error('Email not configured (missing GMAIL_USER/GMAIL_PASS in .env)');
    }
    return this.transporter.sendMail(opts);
  }
};
