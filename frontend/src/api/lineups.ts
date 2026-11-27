import { withOfflineFallback, requireOnline, refreshAfterLibraryChange } from '../utils/offlineLibrary';
import axios from 'axios';
import { ServiceLineup, ServiceLineupInput } from '../types';

const BASE = import.meta.env.VITE_API_URL || '';
const api = axios.create({ baseURL: BASE, timeout: 12000 });
api.interceptors.request.use(config => { if (config.method !== 'get') requireOnline(); return config; });
api.interceptors.response.use(response => { if (response.config.method !== 'get') void refreshAfterLibraryChange(); return response; });

export const fetchLineups = () =>
  withOfflineFallback(() => api.get<ServiceLineup[]>('/api/lineups').then(r => r.data), library => library.lineups);

export const fetchLineup = (id: string) =>
  withOfflineFallback(() => api.get<ServiceLineup>(`/api/lineups/${id}`).then(r => r.data), library => library.lineups.find(item => item.id === id));

export const addLineup = (data: ServiceLineupInput) =>
  api.post<ServiceLineup>('/api/lineups', data).then(r => r.data);

export const updateLineup = (id: string, data: ServiceLineupInput) =>
  api.put<ServiceLineup>(`/api/lineups/${id}`, data).then(r => r.data);

export const deleteLineup = (id: string) =>
  api.delete(`/api/lineups/${id}`).then(r => r.data);