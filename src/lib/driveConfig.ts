export const GOOGLE_CLIENT_ID =
  import.meta.env.VITE_GOOGLE_CLIENT_ID || '510038044970-m412d41ktj56klrb5etpvcoo2j0554ra.apps.googleusercontent.com'

/** Non-sensitive per-file scope: the teacher signs in to their own Drive. */
export const DRIVE_SCOPE = 'https://www.googleapis.com/auth/drive.file'

export const DRIVE_FILE_NAME = '班级座位表编排器_云端存档.json'
export const DRIVE_APP = 'seating-chart-editor'
export const DRIVE_KIND = 'main-backup'
export const DRIVE_SESSION_KEY = 'classroom-seating-chart-drive-session'
export const DRIVE_DEBOUNCE_MS = 1500
