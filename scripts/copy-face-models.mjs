import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const rootDir = path.resolve(__dirname, '..');
const srcDir = path.join(rootDir, 'node_modules', '@vladmandic', 'face-api', 'model');
const destDir = path.join(rootDir, 'public', 'models');

const PREFIXES = [
  'ssd_mobilenetv1_model-',
  'ssd_mobilenetv1_model.',
  'face_landmark_68_model-',
  'face_landmark_68_model.',
  'face_recognition_model-',
  'face_recognition_model.',
];

if (!fs.existsSync(srcDir)) {
  console.error(`Model source directory not found: ${srcDir}`);
  process.exit(1);
}

fs.mkdirSync(destDir, { recursive: true });

const files = fs.readdirSync(srcDir).filter((file) =>
  PREFIXES.some((prefix) => file.startsWith(prefix))
);

if (files.length === 0) {
  console.error(`No matching face model files found in ${srcDir}`);
  process.exit(1);
}

let copied = 0;
let totalBytes = 0;
for (const file of files) {
  const from = path.join(srcDir, file);
  const to = path.join(destDir, file);
  fs.copyFileSync(from, to);
  totalBytes += fs.statSync(to).size;
  copied++;
}

console.log(
  `Copied ${copied} face model files (${(totalBytes / (1024 * 1024)).toFixed(2)} MB) to public/models/`
);
