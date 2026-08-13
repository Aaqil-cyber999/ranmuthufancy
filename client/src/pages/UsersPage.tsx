import { useState } from 'react';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { Plus, Edit, Trash2, Shield, CheckCircle2, Ban } from 'lucide-react';
import toast from 'react-hot-toast';
import api from '../lib/api';
import { queryKeys } from '../lib/queryKeys';
import { Card } from '../components/ui/Card';
import { Button } from '../components/ui/Button';
import { Modal } from '../components/ui/Modal';
import { Input } from '../components/ui/Input';
import { Select } from '../components/ui/Select';
import { DataTable } from '../components/ui/DataTable';
import { StatusBadge } from '../components/ui/StatusBadge';
import { ConfirmDialog } from '../components/ui/ConfirmDialog';
import type { User, UserRole } from '../types';

export default function UsersPage() {
  const queryClient = useQueryClient();
  const [showModal, setShowModal] = useState(false);
  const [editing, setEditing] = useState<User | null>(null);
  const [deleting, setDeleting] = useState<User | null>(null);
  const [form, setForm] = useState({ firstName: '', lastName: '', email: '', password: '', role: 'CASHIER' as string });

  const { data: users, isLoading } = useQuery({
    queryKey: queryKeys.users.list,
    queryFn: async () => {
      const res = await api.get('/users');
      return res.data.data as User[];
    },
  });

  const createMutation = useMutation({
    mutationFn: async (d: typeof form) => api.post('/users', d),
    onSuccess: () => { queryClient.invalidateQueries({ queryKey: queryKeys.users.all }); toast.success('User created'); setShowModal(false); resetForm(); },
    onError: (error: Error & { response?: { data?: { message?: string } } }) => toast.error(error.response?.data?.message || 'Failed to create user'),
  });

  const updateMutation = useMutation({
    mutationFn: async ({ id, data }: { id: string; data: Omit<typeof form, 'password'> & { password?: string } }) => api.put(`/users/${id}`, data),
    onSuccess: () => { queryClient.invalidateQueries({ queryKey: queryKeys.users.all }); toast.success('User updated'); setShowModal(false); resetForm(); },
    onError: (error: Error & { response?: { data?: { message?: string } } }) => toast.error(error.response?.data?.message || 'Failed to update user'),
  });

  const deleteMutation = useMutation({
    mutationFn: async (id: string) => api.delete(`/users/${id}`),
    onSuccess: () => { queryClient.invalidateQueries({ queryKey: queryKeys.users.all }); toast.success('User deleted'); setDeleting(null); },
    onError: (error: Error & { response?: { data?: { message?: string } } }) => toast.error(error.response?.data?.message || 'Failed to delete user'),
  });

  const toggleActiveMutation = useMutation({
    mutationFn: async ({ id, isActive }: { id: string; isActive: boolean }) => api.put(`/users/${id}`, { isActive }),
    onSuccess: () => { queryClient.invalidateQueries({ queryKey: queryKeys.users.all }); toast.success('User status updated'); },
    onError: (error: Error & { response?: { data?: { message?: string } } }) => toast.error(error.response?.data?.message || 'Failed to update user status'),
  });

  const resetForm = () => { setForm({ firstName: '', lastName: '', email: '', password: '', role: 'CASHIER' }); setEditing(null); };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (editing) {
      const data: Omit<typeof form, 'password'> & { password?: string } = { firstName: form.firstName, lastName: form.lastName, email: form.email, role: form.role };
      if (form.password) data.password = form.password;
      updateMutation.mutate({ id: editing.id, data });
    } else {
      createMutation.mutate(form);
    }
  };

  const columns = [
    {
      key: 'name',
      header: 'User',
      render: (item: User) => (
        <div className="flex items-center gap-3">
          <div className="flex h-9 w-9 items-center justify-center rounded-full bg-primary-100 text-sm font-medium text-primary-600 dark:bg-primary-900/30 dark:text-primary-400">
            {item.firstName?.charAt(0)?.toUpperCase() || '?'}
          </div>
          <div>
            <p className="font-medium text-gray-900 dark:text-white">{item.firstName} {item.lastName}</p>
            <p className="text-xs text-gray-500 dark:text-gray-400">{item.email}</p>
          </div>
        </div>
      ),
    },
    {
      key: 'role',
      header: 'Role',
      render: (item: User) => (
        <div className="flex items-center gap-1.5">
          <Shield className="h-3.5 w-3.5 text-gray-400" />
          <span className="capitalize text-sm text-gray-700 dark:text-gray-300">{item.role}</span>
        </div>
      ),
    },
    {
      key: 'status',
      header: 'Status',
      render: (item: User) => (
        <div className="flex items-center gap-2">
          <StatusBadge status={item.isActive ? 'active' : 'inactive'} />
          <button
            onClick={() => toggleActiveMutation.mutate({ id: item.id, isActive: !item.isActive })}
            className="inline-flex items-center gap-1 rounded-md border border-gray-300 px-2 py-1 text-xs font-medium text-gray-600 hover:bg-gray-50 dark:border-gray-600 dark:text-gray-300 dark:hover:bg-gray-700"
          >
            {item.isActive ? <Ban className="h-3.5 w-3.5" /> : <CheckCircle2 className="h-3.5 w-3.5" />}
            {item.isActive ? 'Deactivate' : 'Activate'}
          </button>
        </div>
      ),
    },
    {
      key: 'created',
      header: 'Joined',
      render: (item: User) => <span className="text-sm text-gray-500 dark:text-gray-400">{new Date(item.createdAt).toLocaleDateString()}</span>,
    },
  ];

  return (
    <div className="space-y-6">
      <div className="flex items-center justify-between">
        <div>
          <h2 className="text-2xl font-bold text-gray-900 dark:text-white">Users</h2>
          <p className="text-sm text-gray-500 dark:text-gray-400">Manage system users and roles</p>
        </div>
        <Button onClick={() => { resetForm(); setShowModal(true); }} icon={<Plus className="h-4 w-4" />}>Add User</Button>
      </div>

      <Card padding={false}>
        <DataTable
          columns={columns}
          data={(users || []) as User[]}
          loading={isLoading}
          searchable
          searchPlaceholder="Search users..."
          searchKeys={['firstName', 'lastName', 'email']}
          keyExtractor={(item) => String(item.id)}
          emptyMessage="No users found"
          actions={[
            { label: 'Edit', icon: <Edit className="h-4 w-4" />, onClick: (item) => { const u = item as unknown as User; setEditing(u); setForm({ firstName: u.firstName, lastName: u.lastName, email: u.email, password: '', role: u.role }); setShowModal(true); } },
            { label: 'Delete', icon: <Trash2 className="h-4 w-4" />, variant: 'danger', onClick: (item) => setDeleting(item as unknown as User) },
          ]}
        />
      </Card>

      <Modal isOpen={showModal} onClose={() => { setShowModal(false); resetForm(); }} title={editing ? 'Edit User' : 'Add User'}>
        <form onSubmit={handleSubmit} className="space-y-4">
          <Input label="First Name" value={form.firstName} onChange={(e) => setForm({ ...form, firstName: e.target.value })} required />
          <Input label="Last Name" value={form.lastName} onChange={(e) => setForm({ ...form, lastName: e.target.value })} required />
          <Input label="Email" type="email" value={form.email} onChange={(e) => setForm({ ...form, email: e.target.value })} required />
          <Input
            label={editing ? 'New Password (leave blank to keep current)' : 'Password'}
            type="password"
            value={form.password}
            onChange={(e) => setForm({ ...form, password: e.target.value })}
            required={!editing}
            minLength={6}
          />
          <Select
            label="Role"
            value={form.role}
            onChange={(e) => setForm({ ...form, role: e.target.value })}
            options={[
              { value: 'ADMIN', label: 'Admin' },
              { value: 'MANAGER', label: 'Manager' },
              { value: 'CASHIER', label: 'Cashier' },
              { value: 'INVENTORY', label: 'Inventory Staff' },
              { value: 'STORE_MANAGER', label: 'Store Manager' },
            ]}
          />
          <div className="flex justify-end gap-3 pt-4">
            <Button type="button" variant="outline" onClick={() => { setShowModal(false); resetForm(); }}>Cancel</Button>
            <Button type="submit" loading={createMutation.isPending || updateMutation.isPending}>{editing ? 'Update' : 'Create'}</Button>
          </div>
        </form>
      </Modal>

      <ConfirmDialog isOpen={!!deleting} onClose={() => setDeleting(null)} onConfirm={() => deleting && deleteMutation.mutate(deleting.id)} title="Delete User" message={`Delete user "${deleting?.firstName} ${deleting?.lastName}"? This action cannot be undone.`} loading={deleteMutation.isPending} confirmLabel="Delete" />
    </div>
  );
}
