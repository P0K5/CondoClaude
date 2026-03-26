import { supabaseAdmin } from './supabase';

// Allowed MIME types for file uploads
const ALLOWED_MIME_TYPES = [
  'image/jpeg',
  'image/png',
  'image/webp',
  'application/pdf',
  'application/msword',
  'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
  'application/vnd.ms-excel',
  'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
];

// Allowed file extensions (double-check)
const ALLOWED_EXTENSIONS = ['.jpg', '.jpeg', '.png', '.webp', '.pdf', '.doc', '.docx', '.xls', '.xlsx'];

// Maximum file size: 10MB
const MAX_FILE_SIZE = 10 * 1024 * 1024;

/**
 * Validate file type and size
 * @param file - The file to validate
 * @throws Error if file type or size is invalid
 */
function validateFile(file: File): void {
  // Check MIME type
  if (!ALLOWED_MIME_TYPES.includes(file.type)) {
    throw new Error(
      `Invalid file type: ${file.type}. Allowed types: images (jpg, png, webp), PDFs, and documents (doc, docx, xls, xlsx)`
    );
  }

  // Check file extension
  const fileName = file.name.toLowerCase();
  const fileExtension = fileName.substring(fileName.lastIndexOf('.'));
  if (!ALLOWED_EXTENSIONS.includes(fileExtension)) {
    throw new Error(
      `Invalid file extension: ${fileExtension}. Allowed extensions: ${ALLOWED_EXTENSIONS.join(', ')}`
    );
  }

  // Check file size
  if (file.size > MAX_FILE_SIZE) {
    throw new Error(`File size exceeds 10MB limit. File size: ${(file.size / 1024 / 1024).toFixed(2)}MB`);
  }
}

/**
 * Upload a file to Supabase Storage
 * @param bucket - The bucket name (e.g., 'condogest-files')
 * @param path - The path within the bucket (e.g., 'expenses/123/2024/filename.pdf')
 * @param file - The file to upload
 * @returns Promise resolving to the public URL
 * @throws Error with descriptive message on failure
 */
export async function uploadFile(bucket: string, path: string, file: File): Promise<string> {
  try {
    validateFile(file);

    const { data, error } = await supabaseAdmin.storage
      .from(bucket)
      .upload(path, file, { upsert: false });

    if (error) {
      throw new Error(`Failed to upload file: ${error.message}`);
    }

    if (!data) {
      throw new Error('No data returned from upload');
    }

    // Return the public URL
    const publicUrl = getFileUrl(bucket, data.path);
    return publicUrl;
  } catch (error) {
    if (error instanceof Error) {
      throw error;
    }
    throw new Error('Unknown error occurred during file upload');
  }
}

/**
 * Delete a file from Supabase Storage
 * @param bucket - The bucket name
 * @param path - The path to the file
 * @throws Error with descriptive message on failure
 */
export async function deleteFile(bucket: string, path: string): Promise<void> {
  try {
    const { error } = await supabaseAdmin.storage.from(bucket).remove([path]);

    if (error) {
      throw new Error(`Failed to delete file: ${error.message}`);
    }
  } catch (error) {
    if (error instanceof Error) {
      throw error;
    }
    throw new Error('Unknown error occurred during file deletion');
  }
}

/**
 * Get the public URL for a file
 * @param bucket - The bucket name
 * @param path - The path to the file
 * @returns The public URL of the file
 */
export function getFileUrl(bucket: string, path: string): string {
  const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL;

  if (!supabaseUrl) {
    throw new Error('NEXT_PUBLIC_SUPABASE_URL environment variable is not set');
  }

  // Construct the public URL for the file
  return `${supabaseUrl}/storage/v1/object/public/${bucket}/${path}`;
}
