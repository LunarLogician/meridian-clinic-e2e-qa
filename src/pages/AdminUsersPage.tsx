import React, {useCallback, useEffect, useState} from 'react';
import {Plus, Search, X} from 'lucide-react';
import {apiRequest} from '../lib/apiClient';
import {TestingTools} from '../components/TestingTools';
import {AdminUserListItem, UserRole} from '../types/api';

const ROLES: UserRole[] = ['patient', 'doctor', 'staff', 'admin', 'management'];

function roleBadgeStyle(role: UserRole): string {
  switch (role) {
    case 'admin':
      return 'bg-rose-50 text-rose-800 border-rose-200';
    case 'doctor':
      return 'bg-teal-50 text-teal-800 border-teal-200';
    case 'staff':
      return 'bg-sky-50 text-sky-800 border-sky-200';
    case 'management':
      return 'bg-amber-50 text-amber-800 border-amber-200';
    case 'patient':
      return 'bg-slate-100 text-slate-700 border-slate-200';
  }
}

export function AdminUsersPage() {
  const [users, setUsers] = useState<AdminUserListItem[]>([]);
  const [roleFilter, setRoleFilter] = useState<string>('');
  const [search, setSearch] = useState('');
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [actionError, setActionError] = useState<string | null>(null);

  // Create user modal state
  const [showCreateModal, setShowCreateModal] = useState(false);
  const [fullName, setFullName] = useState('');
  const [email, setEmail] = useState('');
  const [phone, setPhone] = useState('');
  const [password, setPassword] = useState('');
  const [role, setRole] = useState<UserRole>('staff');
  const [specialty, setSpecialty] = useState('');
  const [roomNumber, setRoomNumber] = useState('');
  const [createSubmitting, setCreateSubmitting] = useState(false);
  const [createError, setCreateError] = useState<string | null>(null);

  const fetchUsers = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const params = new URLSearchParams();
      if (roleFilter) params.set('role', roleFilter);
      if (search.trim()) params.set('search', search.trim());
      const qs = params.toString() ? `?${params.toString()}` : '';
      const res = await apiRequest<{users: AdminUserListItem[]}>(
        `/api/admin/users${qs}`
      );
      setUsers(res.users);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to load users.');
    } finally {
      setLoading(false);
    }
  }, [roleFilter, search]);

  useEffect(() => {
    void fetchUsers();
  }, [fetchUsers]);

  const handleRoleChange = async (userId: string, nextRole: UserRole) => {
    setActionError(null);
    try {
      const payload: {role: UserRole} = {role: nextRole};
      await apiRequest(`/api/admin/users/${userId}`, {
        method: 'PATCH',
        body: JSON.stringify(payload),
      });
      await fetchUsers();
    } catch (err) {
      setActionError(
        err instanceof Error ? err.message : 'Failed to update user role.'
      );
    }
  };

  const handleToggleActive = async (userItem: AdminUserListItem) => {
    setActionError(null);
    try {
      await apiRequest(`/api/admin/users/${userItem.id}`, {
        method: 'PATCH',
        body: JSON.stringify({isActive: !userItem.isActive}),
      });
      await fetchUsers();
    } catch (err) {
      setActionError(
        err instanceof Error ? err.message : 'Failed to update user status.'
      );
    }
  };

  const handleCreateUser = async (e: React.FormEvent) => {
    e.preventDefault();
    setCreateSubmitting(true);
    setCreateError(null);
    try {
      await apiRequest('/api/admin/users', {
        method: 'POST',
        body: JSON.stringify({
          fullName,
          email,
          phone: phone.trim() || null,
          password,
          role,
          specialty: role === 'doctor' ? specialty : undefined,
          roomNumber: role === 'doctor' && roomNumber.trim() ? roomNumber.trim() : undefined,
        }),
      });
      setShowCreateModal(false);
      setFullName('');
      setEmail('');
      setPhone('');
      setPassword('');
      setRole('staff');
      setSpecialty('');
      setRoomNumber('');
      await fetchUsers();
    } catch (err) {
      setCreateError(
        err instanceof Error ? err.message : 'Failed to create user.'
      );
    } finally {
      setCreateSubmitting(false);
    }
  };

  return (
    <div className="space-y-6">
      <TestingTools />
      <div className="card p-6 flex flex-col sm:flex-row gap-4 items-stretch sm:items-end justify-between">
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 flex-1">
          <div>
            <label
              htmlFor="admin-user-search"
              className="block text-xs font-semibold text-slate-700 mb-1.5"
            >
              Search name or email
            </label>
            <div className="relative">
              <Search className="w-4 h-4 text-slate-400 absolute left-3 top-2.5" />
              <input
                id="admin-user-search"
                type="text"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Search accounts"
                className="w-full pl-9 pr-3 py-2 text-sm rounded-2xl border-[1.5px] border-slate-200 bg-white focus:border-teal-400 focus:outline-none focus:ring-2 focus:ring-teal-200"
              />
            </div>
          </div>

          <div>
            <label
              htmlFor="admin-role-filter"
              className="block text-xs font-semibold text-slate-700 mb-1.5"
            >
              Filter by role
            </label>
            <select
              id="admin-role-filter"
              value={roleFilter}
              onChange={(e) => setRoleFilter(e.target.value)}
              className="w-full px-3 py-2 text-sm rounded-2xl border-[1.5px] border-slate-200 bg-white focus:border-teal-400 focus:outline-none focus:ring-2 focus:ring-teal-200"
            >
              <option value="">All roles</option>
              {ROLES.map((r) => (
                <option key={r} value={r}>
                  {r}
                </option>
              ))}
            </select>
          </div>
        </div>

        <button
          type="button"
          onClick={() => {
            setCreateError(null);
            setShowCreateModal(true);
          }}
          className="btn-primary cursor-pointer whitespace-nowrap shrink-0"
        >
          <Plus className="w-4 h-4" />
          <span>Create user</span>
        </button>
      </div>

      {error && (
        <div
          role="alert"
          className="text-sm text-rose-700 bg-rose-50 border border-rose-200 rounded-[18px] px-4 py-3"
        >
          {error}
        </div>
      )}

      {actionError && (
        <div
          role="alert"
          className="text-sm bg-amber-50 border border-amber-200 text-amber-900 rounded-[18px] px-4 py-3 font-medium"
        >
          {actionError}
        </div>
      )}

      {loading ? (
        <div className="card p-6 animate-pulse h-48" />
      ) : (
        <div className="card overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead className="sticky top-0 z-10 bg-slate-50">
                <tr className="border-b border-slate-200 text-xs font-semibold uppercase tracking-wide text-slate-600">
                  <th className="py-3.5 px-5 w-1/4">Name</th>
                  <th className="py-3.5 px-5 w-1/4">Email</th>
                  <th className="py-3.5 px-5 w-1/5">Role</th>
                  <th className="py-3.5 px-5 w-1/6">Status</th>
                  <th className="py-3.5 px-5 text-right">Account access</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 text-sm">
                {users.map((item) => (
                  <tr
                    key={item.id}
                    className="hover:bg-slate-50/80 transition-colors"
                  >
                    <td className="py-3.5 px-5">
                      <div className="font-semibold text-slate-900">
                        {item.fullName}
                      </div>
                      {item.doctorProfile?.specialty && (
                        <div className="text-xs text-slate-500 mt-0.5">
                          {item.doctorProfile.specialty}
                        </div>
                      )}
                    </td>
                    <td className="py-3.5 px-5 text-slate-600 text-xs">
                      {item.email}
                    </td>
                    <td className="py-3.5 px-5">
                      <div
                        className={`inline-flex items-center rounded-full border px-2.5 py-0.5 ${roleBadgeStyle(
                          item.role
                        )}`}
                      >
                        <select
                          aria-label={`Role for ${item.fullName}`}
                          value={item.role}
                          onChange={(e) =>
                            void handleRoleChange(item.id, e.target.value as UserRole)
                          }
                          className="bg-transparent text-xs font-semibold capitalize focus:outline-none cursor-pointer pr-1"
                        >
                          {ROLES.map((r) => (
                            <option key={r} value={r} className="text-slate-900 bg-white">
                              {r}
                            </option>
                          ))}
                        </select>
                      </div>
                    </td>
                    <td className="py-3.5 px-5">
                      <span
                        className={`inline-flex items-center px-2.5 py-0.5 rounded-full border text-xs font-semibold ${
                          item.isActive
                            ? 'bg-emerald-50 text-emerald-800 border-emerald-200'
                            : 'bg-slate-100 text-slate-600 border-slate-200'
                        }`}
                      >
                        {item.isActive ? 'Active' : 'Inactive'}
                      </span>
                    </td>
                    <td className="py-3.5 px-5 text-right">
                      <button
                        type="button"
                        onClick={() => void handleToggleActive(item)}
                        className={`px-3 py-1.5 text-xs font-medium rounded-2xl border transition-colors cursor-pointer whitespace-nowrap focus:outline-none focus:ring-2 focus:ring-teal-600 focus:ring-offset-2 ${
                          item.isActive
                            ? 'text-rose-700 border-rose-200 bg-rose-50 hover:bg-rose-100'
                            : 'text-teal-700 border-teal-200 bg-teal-50 hover:bg-teal-100'
                        }`}
                      >
                        {item.isActive ? 'Deactivate' : 'Activate'}
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {showCreateModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/40 p-4">
          <div className="bg-white border border-slate-200/60 shadow-2xl rounded-[18px] max-w-lg w-full p-6">
            <div className="flex items-center justify-between pb-4 border-b border-dashed border-slate-200">
              <h2 className="text-2xl text-slate-900">
                Create Clinic Account
              </h2>
              <button
                type="button"
                onClick={() => setShowCreateModal(false)}
                aria-label="Close modal"
                className="p-1.5 text-slate-500 hover:text-slate-900 rounded-2xl cursor-pointer focus:outline-none focus:ring-2 focus:ring-teal-600 focus:ring-offset-2"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <form onSubmit={handleCreateUser} className="mt-4 space-y-4">
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1.5">
                  Full Name
                </label>
                <input
                  type="text"
                  required
                  minLength={2}
                  value={fullName}
                  onChange={(e) => setFullName(e.target.value)}
                  className="w-full px-3 py-2 text-sm rounded-2xl border-[1.5px] border-slate-200 bg-white focus:border-teal-400 focus:outline-none focus:ring-2 focus:ring-teal-200"
                />
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1.5">
                    Email
                  </label>
                  <input
                    type="email"
                    required
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                    className="w-full px-3 py-2 text-sm rounded-2xl border-[1.5px] border-slate-200 bg-white focus:border-teal-400 focus:outline-none focus:ring-2 focus:ring-teal-200"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1.5">
                    Phone (optional)
                  </label>
                  <input
                    type="tel"
                    value={phone}
                    onChange={(e) => setPhone(e.target.value)}
                    className="w-full px-3 py-2 text-sm rounded-2xl border-[1.5px] border-slate-200 bg-white focus:border-teal-400 focus:outline-none focus:ring-2 focus:ring-teal-200"
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1.5">
                    Role
                  </label>
                  <select
                    value={role}
                    onChange={(e) => setRole(e.target.value as UserRole)}
                    className="w-full px-3 py-2 text-sm rounded-2xl border border-slate-300 bg-white capitalize focus:outline-none focus:ring-2 focus:ring-teal-600 focus:ring-offset-2"
                  >
                    {ROLES.map((r) => (
                      <option key={r} value={r}>
                        {r}
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1.5">
                    Password (min 8 chars)
                  </label>
                  <input
                    type="password"
                    required
                    minLength={8}
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    className="w-full px-3 py-2 text-sm rounded-2xl border-[1.5px] border-slate-200 bg-white focus:border-teal-400 focus:outline-none focus:ring-2 focus:ring-teal-200"
                  />
                </div>
              </div>

              {role === 'doctor' && (
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 pt-1">
                  <div>
                    <label className="block text-xs font-semibold text-slate-700 mb-1.5">
                      Specialty (required)
                    </label>
                    <input
                      type="text"
                      required
                      value={specialty}
                      onChange={(e) => setSpecialty(e.target.value)}
                      placeholder="e.g. Cardiology"
                      className="w-full px-3 py-2 text-sm rounded-2xl border-[1.5px] border-slate-200 bg-white focus:border-teal-400 focus:outline-none focus:ring-2 focus:ring-teal-200"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-semibold text-slate-700 mb-1.5">
                      Room Number (optional)
                    </label>
                    <input
                      type="text"
                      value={roomNumber}
                      onChange={(e) => setRoomNumber(e.target.value)}
                      placeholder="e.g. 204B"
                      className="w-full px-3 py-2 text-sm rounded-2xl border-[1.5px] border-slate-200 bg-white focus:border-teal-400 focus:outline-none focus:ring-2 focus:ring-teal-200"
                    />
                  </div>
                </div>
              )}

              {createError && (
                <div
                  role="alert"
                  className="text-sm text-rose-700 bg-rose-50 border border-rose-200 rounded-2xl px-3.5 py-2.5"
                >
                  {createError}
                </div>
              )}

              <div className="flex justify-end gap-3 pt-2">
                <button
                  type="button"
                  onClick={() => setShowCreateModal(false)}
                  className="btn-ghost cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={createSubmitting}
                  className="btn-primary cursor-pointer"
                >
                  {createSubmitting ? 'Creating...' : 'Create account'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
