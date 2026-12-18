import { supabase } from './supabaseClient.js';
import { APP_CONFIG } from '../config.js';

function normalizeIdentifierToEmail(identifier) {
  const clean = String(identifier || '').trim().toLowerCase();
  if (/^\d{16}$/.test(clean)) {
    return `${clean}@${APP_CONFIG.WARGA_EMAIL_DOMAIN}`;
  }
  if (!clean.includes('@')) {
    return `${clean}@${APP_CONFIG.PAMONG_EMAIL_DOMAIN}`;
  }
  return clean;
}

export const AppAPI = {
  async login(identifier, password) {
    const email = normalizeIdentifierToEmail(identifier);
    const { data, error } = await supabase.auth.signInWithPassword({
      email,
      password
    });

    if (error) {
      throw new Error('Akun atau kata sandi salah.');
    }

    const profile = await this.getProfile(data.user.id);
    if (!profile || !profile.is_active) {
      await supabase.auth.signOut();
      throw new Error('Profil belum terdaftar atau akun dinonaktifkan.');
    }
    return profile;
  },

  async logout() {
    await supabase.auth.signOut();
    sessionStorage.removeItem('user_profile');
  },

  async getProfile(userId) {
    const { data, error } = await supabase
      .from('profiles')
      .select(`
        id,
        role,
        nama_lengkap,
        nik,
        padukuhan_id,
        jabatan,
        is_active,
        padukuhan ( nama_padukuhan )
      `)
      .eq('id', userId)
      .single();

    if (error) return null;
    sessionStorage.setItem('user_profile', JSON.stringify(data));
    return data;
  },

  async requireRole(allowedRoles = [], basePath = '../') {
    const { data: { user }, error } = await supabase.auth.getUser();
    if (error || !user) {
      window.location.replace(`${basePath}index.html`);
      return null;
    }

    const profile = await this.getProfile(user.id);
    if (!profile || !profile.is_active) {
      await this.logout();
      window.location.replace(`${basePath}index.html`);
      return null;
    }

    if (allowedRoles.length > 0 && !allowedRoles.includes(profile.role)) {
      const target = APP_CONFIG.ROLE_ROUTES[profile.role] || 'index.html';
      window.location.replace(`${basePath}${target}`);
      return null;
    }

    return profile;
  },

  async redirectIfAuthenticated(basePath = './') {
    const { data: { user } } = await supabase.auth.getUser();
    if (!user) return;
    const profile = await this.getProfile(user.id);
    if (profile && profile.is_active) {
      const target = APP_CONFIG.ROLE_ROUTES[profile.role];
      if (target) window.location.replace(`${basePath}${target}`);
    }
  },

  async getDaftarPenduduk({ search = '' } = {}) {
    let query = supabase
      .from('master_penduduk')
      .select(`
        id,
        nik,
        no_kk,
        nama,
        status_dasar,
        no_wa,
        sync_status,
        wilayah_rt (
          rt,
          rw,
          padukuhan ( nama_padukuhan )
        )
      `)
      .order('nama', { ascending: true })
      .limit(100);

    const safeKeyword = search.trim().replace(/[,()%]/g, '');
    if (safeKeyword) {
      query = query.or(`nama.ilike.%${safeKeyword}%,nik.ilike.%${safeKeyword}%`);
    }

    const { data, error } = await query;
    if (error) throw error;
    return data || [];
  },

  getFileUrl(relativePath) {
    if (!relativePath) return '';
    if (/^https?:\/\//i.test(relativePath)) return relativePath;
    return `${APP_CONFIG.STORAGE_BASE_URL.replace(/\/$/, '')}/${relativePath.replace(/^\//, '')}`;
  }
};
