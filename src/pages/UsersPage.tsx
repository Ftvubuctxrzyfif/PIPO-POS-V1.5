import React, { useCallback, useEffect, useState } from 'react';
import { Edit, Plus } from 'lucide-react';
import { useApp } from '../context/AppContext.tsx';
import { formatDateTime } from '../i18n/index.ts';
import { Modal } from '../components/Modal.tsx';

export const UsersPage: React.FC = () => {
  const { api, lang, t, toast } = useApp();
  const [tab, setTab] = useState<'users' | 'logs'>('users');
  const [users, setUsers] = useState<any[]>([]);
  const [logs, setLogs] = useState<any[]>([]);
  const [allPerms, setAllPerms] = useState<string[]>([]);
  const [rolePresets, setRolePresets] = useState<Record<string, string[]>>({});

  const [showModal, setShowModal] = useState(false);
  const [editing, setEditing] = useState<any | null>(null);
  const [form, setForm] = useState<{
    username: string;
    full_name: string;
    password: string;
    role: 'admin' | 'manager' | 'cashier' | 'technician';
    active: boolean;
    permissions: string[];
  }>({ username: '', full_name: '', password: '', role: 'cashier', active: true, permissions: [] });

  const load = useCallback(async () => {
    const [u, m, l] = await Promise.all([
      api('/api/users'),
      api('/api/meta/permissions'),
      api('/api/activity-logs'),
    ]);
    setUsers(u);
    setAllPerms(m.allPermissions);
    setRolePresets(m.rolePresets);
    setLogs(l);
  }, [api]);

  useEffect(() => {
    load();
  }, [load]);

  const openNew = () => {
    setEditing(null);
    setForm({
      username: '',
      full_name: '',
      password: '',
      role: 'cashier',
      active: true,
      permissions: rolePresets.cashier || [],
    });
    setShowModal(true);
  };

  const openEdit = (u: any) => {
    setEditing(u);
    setForm({
      username: u.username,
      full_name: u.full_name,
      password: '',
      role: u.role,
      active: Boolean(u.active),
      permissions: u.permissions || [],
    });
    setShowModal(true);
  };

  const togglePerm = (perm: string) => {
    setForm((f) => ({
      ...f,
      permissions: f.permissions.includes(perm)
        ? f.permissions.filter((p) => p !== perm)
        : [...f.permissions, perm],
    }));
  };

  const save = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      if (editing) {
        await api(`/api/users/${editing.id}`, { method: 'PUT', body: JSON.stringify(form) });
      } else {
        await api('/api/users', { method: 'POST', body: JSON.stringify(form) });
      }
      toast(t('save') + ' ✓', 'success');
      setShowModal(false);
      load();
    } catch (err) {
      toast(err instanceof Error ? err.message : 'Save failed', 'error');
    }
  };

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h2 className="text-xl font-bold text-slate-900">{t('nav_users')}</h2>
        <div className="flex items-center gap-2">
          <div className="flex items-center gap-1 p-1 bg-slate-200/70 rounded-lg text-sm">
            <button onClick={() => setTab('users')} className={`px-3 py-1.5 rounded-md font-medium ${tab === 'users' ? 'bg-white shadow-sm' : 'text-slate-600'}`}>{t('nav_users')}</button>
            <button onClick={() => setTab('logs')} className={`px-3 py-1.5 rounded-md font-medium ${tab === 'logs' ? 'bg-white shadow-sm' : 'text-slate-600'}`}>{t('activityLogs')}</button>
          </div>
          {tab === 'users' && (
            <button onClick={openNew} className="flex items-center gap-1.5 px-3.5 py-2 bg-blue-700 hover:bg-blue-800 text-white text-sm font-medium rounded-lg">
              <Plus className="w-4 h-4" />
              <span>{t('addUser')}</span>
            </button>
          )}
        </div>
      </div>

      {tab === 'users' ? (
        <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
          <div className="overflow-x-auto">
          <table className="w-full text-sm">
            <thead className="bg-slate-50 border-b border-slate-200 text-xs text-slate-600">
              <tr>
                <th className="px-4 py-2.5 text-start">{t('fullName')}</th>
                <th className="px-4 py-2.5 text-start">{t('username')}</th>
                <th className="px-4 py-2.5 text-start">{t('role')}</th>
                <th className="px-4 py-2.5 text-start">{t('status')}</th>
                <th className="px-4 py-2.5 text-end">{t('actions')}</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {users.map((u) => (
                <tr key={u.id} className="hover:bg-slate-50">
                  <td className="px-4 py-2.5 font-semibold">{u.full_name}</td>
                  <td className="px-4 py-2.5 font-mono-num text-xs">{u.username}</td>
                  <td className="px-4 py-2.5 text-xs">{t(`role_${u.role}`)}</td>
                  <td className={`px-4 py-2.5 text-xs font-medium ${u.active ? 'text-emerald-700' : 'text-red-700'}`}>
                    {u.active ? t('active') : 'Disabled'}
                  </td>
                  <td className="px-4 py-2.5 text-end">
                    <button onClick={() => openEdit(u)} className="p-1.5 rounded hover:bg-slate-200"><Edit className="w-4 h-4" /></button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
          </div>
        </div>
      ) : (
        <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
          <div className="overflow-x-auto">
          <table className="w-full text-xs">
            <thead className="bg-slate-50 border-b border-slate-200 text-slate-600">
              <tr>
                <th className="px-4 py-2 text-start">{t('date')}</th>
                <th className="px-4 py-2 text-start">{t('username')}</th>
                <th className="px-4 py-2 text-start">Action</th>
                <th className="px-4 py-2 text-start">Details</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {logs.map((l) => (
                <tr key={l.id}>
                  <td className="px-4 py-2 font-mono-num">{formatDateTime(l.created_at, lang).date} {formatDateTime(l.created_at, lang).time}</td>
                  <td className="px-4 py-2 font-medium">{l.user_name}</td>
                  <td className="px-4 py-2 font-mono-num">{l.action}</td>
                  <td className="px-4 py-2 text-slate-600">{l.details}</td>
                </tr>
              ))}
            </tbody>
          </table>
          </div>
        </div>
      )}

      <Modal open={showModal} onClose={() => setShowModal(false)} title={editing ? t('edit') : t('addUser')} size="lg">
        <form onSubmit={save} className="space-y-4 text-sm">
          <div className="grid grid-cols-2 gap-3">
            <input required disabled={Boolean(editing)} placeholder={t('username')} value={form.username} onChange={(e) => setForm({ ...form, username: e.target.value })} className="px-3 py-2 border border-slate-300 rounded-lg disabled:bg-slate-100" />
            <input required placeholder={t('fullName')} value={form.full_name} onChange={(e) => setForm({ ...form, full_name: e.target.value })} className="px-3 py-2 border border-slate-300 rounded-lg" />
            <input
              type="password"
              required={!editing}
              minLength={editing && !form.password ? 0 : 6}
              placeholder={editing ? 'New password (optional)' : t('password')}
              value={form.password}
              onChange={(e) => setForm({ ...form, password: e.target.value })}
              className="px-3 py-2 border border-slate-300 rounded-lg"
            />
            <select
              value={form.role}
              onChange={(e) => {
                const role = e.target.value as any;
                setForm({ ...form, role, permissions: rolePresets[role] || [] });
              }}
              className="px-3 py-2 border border-slate-300 rounded-lg bg-white"
            >
              <option value="admin">{t('role_admin')}</option>
              <option value="manager">{t('role_manager')}</option>
              <option value="cashier">{t('role_cashier')}</option>
              <option value="technician">{t('role_technician')}</option>
            </select>
          </div>
          <label className="flex items-center gap-2 text-xs">
            <input type="checkbox" checked={form.active} onChange={(e) => setForm({ ...form, active: e.target.checked })} />
            <span>{t('active')}</span>
          </label>
          {form.role !== 'admin' && (
            <div>
              <div className="text-xs font-semibold text-slate-700 mb-2">{t('permissions')}</div>
              <div className="grid grid-cols-2 sm:grid-cols-3 gap-1.5 max-h-56 overflow-auto p-3 border border-slate-200 rounded-lg text-xs">
                {allPerms.map((p) => (
                  <label key={p} className="flex items-center gap-1.5 cursor-pointer">
                    <input type="checkbox" checked={form.permissions.includes(p)} onChange={() => togglePerm(p)} />
                    <span className="font-mono-num">{p}</span>
                  </label>
                ))}
              </div>
            </div>
          )}
          <div className="flex justify-end gap-2 pt-2 border-t border-slate-200">
            <button type="button" onClick={() => setShowModal(false)} className="px-4 py-2 bg-slate-100 rounded-lg">{t('cancel')}</button>
            <button type="submit" className="px-4 py-2 bg-blue-700 text-white rounded-lg font-medium">{t('save')}</button>
          </div>
        </form>
      </Modal>
    </div>
  );
};
