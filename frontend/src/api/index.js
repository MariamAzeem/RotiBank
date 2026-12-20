import api from './client';

const d = (p) => p.then((r) => r.data);

export const authApi = {
  register: (body) => d(api.post('/auth/register', body)),
  login: (body) => d(api.post('/auth/login', body)),
  google: (body) => d(api.post('/auth/google', body)),
  me: () => d(api.get('/auth/me')),
  communityApply: (body) => d(api.post('/auth/community-application', body)),
};

export const listingsApi = {
  list: (params) => d(api.get('/listings', { params })),
  get: (id) => d(api.get(`/listings/${id}`)),
  mine: () => d(api.get('/listings/mine')),
  create: (body) => d(api.post('/listings', body)),
  update: (id, body) => d(api.patch(`/listings/${id}`, body)),
  close: (id) => d(api.delete(`/listings/${id}`)),
  donateRemaining: (id, body) => d(api.post(`/listings/${id}/donate-remaining`, body)),
  advice: (id) => d(api.get(`/listings/${id}/advice`)),
};

export const ordersApi = {
  create: (body) => d(api.post('/orders', body)),
  my: () => d(api.get('/orders/my')),
  cancel: (id) => d(api.patch(`/orders/${id}/cancel`)),
  business: (params) => d(api.get('/orders/business', { params })),
};

export const claimsApi = {
  create: (body) => d(api.post('/claims', body)),
  my: () => d(api.get('/claims/my')),
  cancel: (id) => d(api.patch(`/claims/${id}/cancel`)),
  business: (params) => d(api.get('/claims/business', { params })),
};

export const pickupApi = {
  verify: (code) => d(api.post('/pickup/verify', { code })),
};

export const businessApi = {
  stats: () => d(api.get('/business/stats')),
  getAgreement: () => d(api.get('/business/agreement')),
  putAgreement: (autoDonate) => d(api.put('/business/agreement', { autoDonate })),
};

export const notificationsApi = {
  list: () => d(api.get('/notifications')),
  readAll: () => d(api.post('/notifications/read-all')),
  read: (id) => d(api.patch(`/notifications/${id}/read`)),
};

export const publicApi = {
  impact: () => d(api.get('/public/impact')),
};

export const adminApi = {
  stats: () => d(api.get('/admin/stats')),
  charities: (status) => d(api.get('/admin/charities', { params: status ? { status } : {} })),
  approveCharity: (id) => d(api.patch(`/admin/charities/${id}/approve`)),
  rejectCharity: (id, reason) => d(api.patch(`/admin/charities/${id}/reject`, { reason })),
  community: (status) => d(api.get('/admin/community', { params: status ? { status } : {} })),
  approveCommunity: (id) => d(api.patch(`/admin/community/${id}/approve`)),
  rejectCommunity: (id, reason) => d(api.patch(`/admin/community/${id}/reject`, { reason })),
  users: (role) => d(api.get('/admin/users', { params: role ? { role } : {} })),
  setActive: (id, isActive) => d(api.patch(`/admin/users/${id}/active`, { isActive })),
  listings: (params) => d(api.get('/admin/listings', { params })),
  claims: (status) => d(api.get('/admin/claims', { params: status ? { status } : {} })),
  runLifecycle: (at) => d(api.post('/admin/lifecycle/run', null, { params: at ? { at } : {} })),
};
