/** Bentuk respons standar backend (pkg/response). */
export interface ApiResponse<T> {
  success: boolean;
  message: string;
  data: T;
  meta?: ApiMeta;
  errors?: Record<string, string>;
}

export interface ApiMeta {
  page: number;
  per_page: number;
  total: number;
  total_pages: number;
}

export interface PagedResult<T> {
  items: T[];
  total: number;
  page: number;
  perPage: number;
  totalPages: number;
}

/** Parameter query tabel server-side. */
export interface TableQuery {
  page: number;
  perPage: number;
  search: string;
  sortBy: string;
  sortDir: 'asc' | 'desc';
  filters: Record<string, string>;
}

export interface ApiError {
  status: number;
  message: string;
  fields: Record<string, string>;
  /** Data tambahan pada respons gagal (mis. daftar kandidat duplikat pada 409). */
  data?: unknown;
}

export interface RoleInfo {
  id: number;
  code: string;
  name: string;
}

export interface Profile {
  id: number;
  username: string;
  full_name: string;
  email: string | null;
  employee_id: number | null;
  role: RoleInfo;
  permissions: string[];
  must_change_password: boolean;
}

export interface AuthResponse {
  access_token: string;
  refresh_token: string;
  token_type: string;
  access_expires_at: string;
  refresh_expires_at: string;
  user: Profile;
}

export interface MenuNode {
  id: number;
  code: string;
  title: string;
  icon: string | null;
  path: string | null;
  children?: MenuNode[];
}

export interface UserItem {
  id: number;
  username: string;
  email: string | null;
  full_name: string;
  phone: string | null;
  employee_id: number | null;
  role: RoleInfo | null;
  is_active: boolean;
  must_change_password: boolean;
  locked_until: string | null;
  last_login_at: string | null;
  last_login_ip: string | null;
  created_at: string;
  updated_at: string;
}

export interface RoleItem {
  id: number;
  code: string;
  name: string;
  description: string | null;
  is_system: boolean;
  is_active: boolean;
  user_count: number;
  permission_count: number;
  permission_ids?: number[];
  created_at: string;
  updated_at: string;
}

export interface PermissionItem {
  id: number;
  code: string;
  module: string;
  action: string;
  description: string | null;
}

export interface PermissionGroup {
  module: string;
  permissions: PermissionItem[];
}

export interface SessionItem {
  session_id: string;
  ip: string;
  user_agent: string;
  created_at: string;
}
