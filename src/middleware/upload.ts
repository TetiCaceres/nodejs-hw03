import multer from 'multer';
import fs from 'node:fs';
import path from 'node:path';
import { randomUUID } from 'node:crypto';
import { v2 as cloudinary } from 'cloudinary';

const UPLOAD_DIR = path.resolve(process.cwd(), 'uploads');
fs.mkdirSync(UPLOAD_DIR, { recursive: true });

const MAX_FILE_SIZE = 5 * 1024 * 1024; // 5 MB

// розширення визначаємо за mimetype, а не за іменем, яке надіслав клієнт
const ALLOWED_TYPES = new Map<string, string>([
  ['image/jpeg', '.jpg'],
  ['image/png', '.png'],
  ['image/webp', '.webp'],
  ['image/gif', '.gif'],
]);

const storage = multer.diskStorage({
  destination: (_req, _file, cb) => cb(null, UPLOAD_DIR),
  filename: (_req, file, cb) => cb(null, `${randomUUID()}${ALLOWED_TYPES.get(file.mimetype) ?? ''}`),
});

// Multer: тимчасове збереження файлу з поля "image" на диск у uploads/
export const upload = multer({
  storage,
  limits: { fileSize: MAX_FILE_SIZE, files: 1 },
  fileFilter: (_req, file, cb) => {
    if (ALLOWED_TYPES.has(file.mimetype)) {
      cb(null, true);
    } else {
      cb(Object.assign(new Error('Only jpeg, png, webp and gif images are allowed'), {
        code: 'INVALID_FILE_TYPE',
      }));
    }
  },
});

// Безпечне видалення тимчасового файлу (не кидає помилку, якщо файлу вже немає)
export async function removeLocalFile(filePath?: string) {
  if (!filePath) return;
  try {
    await fs.promises.unlink(filePath);
  } catch {
    /* файл уже видалено */
  }
}

// Завантажує файл на Cloudinary, повертає URL і ЗАВЖДИ видаляє локальну копію
export async function uploadToCloudinary(filePath: string): Promise<string> {
  try {
    cloudinary.config({
      cloud_name: process.env.CLOUDINARY_CLOUD_NAME,
      api_key: process.env.CLOUDINARY_API_KEY,
      api_secret: process.env.CLOUDINARY_API_SECRET,
      secure: true,
    });
    const result = await cloudinary.uploader.upload(filePath, { folder: 'announcements' });
    return result.secure_url;
  } finally {
    await removeLocalFile(filePath);
  }
}
