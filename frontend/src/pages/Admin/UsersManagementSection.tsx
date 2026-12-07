/* ORCHESTRA IA - Etapa 08.3.4-5 */
import './admin-dialogs.css';
import {
  OrchestraDialog,
  OrchestraDialogHeader,
  OrchestraDialogBody,
  OrchestraDialogFooter,
  OrchestraConfirmDialog,
} from '@/components/shared/OrchestraDialog';
import {
  UserPlus as UserCreateDialogIcon,
  Pencil as UserEditDialogIcon,
  UserX as UserDeleteDialogIcon,
} from 'lucide-react';

import { useState, type FormEvent } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Pencil, Plus, Search, Trash2, Users } from 'lucide-react';
import { toast } from 'sonner';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Dialog } from '@/components/ui/dialog';
import { useCurrentSession } from '@/hooks/queries/useAuth';
import { useRoles } from '@/hooks/queries/useAdmin';
import { userManagementService, type ManagedUser, type ManagedUserInput } from '@/services/user-management.service';

type UserForm = { name: string; email: string; status: 'active' | 'inactive'; roleId: string };
const emptyForm = (): UserForm => ({ name: '', email: '', status: 'active', roleId: '' });

export function UsersManagementSection() {
  const queryClient = useQueryClient();
  const session = useCurrentSession();
  const canRead = session.data?.permissions.includes('users.read') ?? false;
  const canManage = session.data?.permissions.includes('users.manage') ?? false;
  const canManageRoles = session.data?.permissions.includes('roles.manage') ?? false;
  const [page, setPage] = useState(1);
  const [searchInput, setSearchInput] = useState('');
  const [search, setSearch] = useState('');
  const [editing, setEditing] = useState<ManagedUser | null>(null);
  const [open, setOpen] = useState(false);
  const [deleteTarget, setDeleteTarget] = useState<ManagedUser | null>(null);
  const [form, setForm] = useState<UserForm>(emptyForm);
  const rolesQuery = useRoles();
  const roleOptions = rolesQuery.data ?? [];

  const usersQuery = useQuery({
    queryKey: ['admin', 'managed-users', page, search],
    queryFn: () => userManagementService.list(page, search),
    enabled: canRead,
  });
  const mutation = useMutation({
    mutationFn: async (input: { id?: string; values: ManagedUserInput }) => {
      if (input.id) return userManagementService.update(input.id, input.values);
      return userManagementService.create(input.values);
    },
    onSuccess: async () => {
      setOpen(false);
      await queryClient.invalidateQueries({ queryKey: ['admin', 'managed-users'] });
      toast.success(editing ? 'Usuário atualizado.' : 'Usuário criado.');
    },
    onError: (error: Error) => toast.error(error.message),
  });
  const deleteMutation = useMutation({
    mutationFn: (id: string) => userManagementService.remove(id),
    onSuccess: async () => {
      await queryClient.invalidateQueries({ queryKey: ['admin', 'managed-users'] });
      toast.success('Usuário excluído.');
    },
    onError: (error: Error) => toast.error(error.message),
  });

  function openCreate() {
    setEditing(null);
    setForm({ ...emptyForm(), roleId: roleOptions.find((role) => role.name === 'consumer')?.id ?? '' });
    setOpen(true);
  }
  function openEdit(user: ManagedUser) {
    setEditing(user);
    setForm({
      name: user.name, email: user.email,
      status: user.status === 'inactive' ? 'inactive' : 'active',
      roleId: user.roles[0]?.id ?? '',
    });
    setOpen(true);
  }
  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!form.name.trim() || (!editing && !form.email.trim())) {
      toast.error('Preencha nome e email.');
      return;
    }
    const values: ManagedUserInput = {
      name: form.name.trim(), status: form.status,
      ...(!editing ? { email: form.email.trim().toLowerCase() } : {}),
    };
    if (canManageRoles && form.roleId && (!editing || form.roleId !== (editing.roles[0]?.id ?? ''))) {
      values.roleId = form.roleId;
    }
    mutation.mutate({ id: editing?.id, values });
  }
  function removeUser(user: ManagedUser) {
    if (user.id === session.data?.user.id) {
      toast.error('Não é permitido excluir sua própria conta.');
      return;
    }

    if (
      !canRead ||
      !canManage ||
      !session.data?.user.id ||
      saving
    ) return;

    setDeleteTarget(user);
  }

  async function confirmRemoveUser() {
    if (
      !deleteTarget ||
      !canRead ||
      !canManage ||
      !session.data?.user.id ||
      saving
    ) return;

    if (deleteTarget.id === session.data.user.id) {
      toast.error('Não é permitido excluir sua própria conta.');
      setDeleteTarget(null);
      return;
    }

    try {
      await deleteMutation.mutateAsync(deleteTarget.id);
      setDeleteTarget(null);
    } catch {
      // A mutation original apresenta o erro.
      // Manter a confirmacao aberta permite tentar novamente.
    }
  }

  const users = usersQuery.data?.data ?? [];
  const pagination = usersQuery.data?.pagination;
  const saving = mutation.isPending || deleteMutation.isPending;

  if (session.isLoading) return <p className="p-4 text-sm text-muted-foreground">Carregando permissoes...</p>;
  if (!canRead) return <p className="rounded-lg border p-6 text-sm text-muted-foreground">Você não tem permissão para visualizar usuários.</p>;

  return (
    <div className="admin-users-section space-y-4">
      <div className="admin-panel">
<div className="admin-panel-heading">
  <div className="admin-heading-identity">
    <div className="admin-heading-icon">
      <Users aria-hidden="true" />
    </div>
    <div>
      <h2>Usuários</h2>
      <p>Gerencie os usuários e seus acessos à plataforma.</p>
    </div>
  </div>
</div>
        <div className="admin-users-toolbar">
          <form className="admin-users-search" onSubmit={(event) => {
            event.preventDefault(); setPage(1); setSearch(searchInput.trim());
          }}>
            <label className="admin-users-search-field">
  <Search className="h-4 w-4 shrink-0 text-muted-foreground" aria-hidden="true" />
            <Input className="max-w-sm" value={searchInput} onChange={(event) => setSearchInput(event.target.value)}
              placeholder="Buscar por nome ou email" aria-label="Buscar usuários" />
</label>
            <Button type="submit" variant="outline">Buscar</Button>
          </form>
          {canManage && <Button onClick={openCreate}><Plus className="mr-2 h-4 w-4" />Novo usuário</Button>}
        </div>
        {usersQuery.isLoading ? (
          <p className="p-6 text-sm text-muted-foreground">Carregando usuários...</p>
        ) : usersQuery.isError ? (
          <p className="p-6 text-sm text-destructive">Não foi possível carregar os usuários.</p>
        ) : users.length === 0 ? (
          <div className="p-8 text-center text-sm text-muted-foreground"><Users className="mx-auto mb-3 h-7 w-7" />Nenhum usuário encontrado.</div>
        ) : (
          <div className="admin-users-table">
            <table className="w-full min-w-[720px] text-sm">
              <thead className="border-b bg-muted/40 text-left text-xs text-muted-foreground">
                <tr>
                  <th className="px-4 py-3">Usuário</th>
                  <th className="px-4 py-3">Email</th>
                  <th className="px-4 py-3">Perfil</th>
                  <th className="px-4 py-3">Status</th>
                  <th className="px-4 py-3">Último login</th>
                  {canManage && <th className="px-4 py-3 text-right">Acoes</th>}
                </tr>
              </thead>
              <tbody>
                {users.map((user) => (
                  <tr key={user.id} className="border-b last:border-0 hover:bg-muted/30">
                    <td className="px-4 py-3 font-medium">{user.name}</td>
                    <td className="px-4 py-3 text-muted-foreground">{user.email}</td>
                    <td className="px-4 py-3">{user.roles.map((role) => role.name).join(', ') || 'Sem perfil'}</td>
                    <td className="px-4 py-3">
                      <span className={user.status === 'active'
                        ? 'admin-user-status rounded-full bg-emerald-500/10 px-2 py-1 text-xs text-emerald-700 dark:text-emerald-400'
                        : 'admin-user-status rounded-full bg-muted px-2 py-1 text-xs text-muted-foreground'}>
                        {user.status === 'active' ? 'Ativo' : 'Inativo'}
                      </span>
                    </td>
                    <td className="px-4 py-3 text-muted-foreground">{user.lastLoginAt
                      ? new Date(user.lastLoginAt).toLocaleString('pt-BR') : 'Nunca'}</td>
                    {canManage && (
                      <td className="whitespace-nowrap px-4 py-3 text-right">
                        <Button variant="ghost" size="sm" onClick={() => openEdit(user)}
                          aria-label={`Editar ${user.name}`}><Pencil className="mr-1 h-4 w-4" />Editar</Button>
                        <Button variant="ghost" size="sm" disabled={saving || user.id === session.data?.user.id}
                          onClick={() => void removeUser(user)} aria-label={`Excluir ${user.name}`}>
                          <Trash2 className="h-4 w-4 text-destructive" />
                        </Button>
                      </td>
                    )}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
        <div className="admin-pagination">
          <span className="text-muted-foreground">{pagination ? `${pagination.total} usuário(s) · Página ${page} de ${Math.max(1, pagination.totalPages)}` : '—'}</span>
          <div className="flex gap-2">
            <Button variant="outline" size="sm" disabled={page <= 1 || usersQuery.isFetching}
              onClick={() => setPage((current) => current - 1)}>Anterior</Button>
            <Button variant="outline" size="sm" disabled={!pagination || page >= pagination.totalPages || usersQuery.isFetching}
              onClick={() => setPage((current) => current + 1)}>Proximo</Button>
          </div>
        </div>
      </div>

      <Dialog open={open} onOpenChange={(value) => { if (!mutation.isPending) setOpen(value); }}>
        <OrchestraDialog dialogSize="md" className="admin-user-dialog">
          <OrchestraDialogHeader
            title={editing ? 'Editar usuário' : 'Novo usuário'}
            description={editing
              ? 'Atualize o nome, status e perfil. O email de identidades Microsoft não é alterado.'
              : 'Crie um usuário no workspace principal com o perfil selecionado.'}
            icon={editing ? <UserEditDialogIcon /> : <UserCreateDialogIcon />}
          />
          <form onSubmit={submit} className="admin-user-dialog-form">
            <OrchestraDialogBody>
            <div className="space-y-2">
              <Label htmlFor="managed-user-name">Nome</Label>
              <Input id="managed-user-name" required minLength={2} maxLength={120} value={form.name}
                onChange={(event) => setForm({ ...form, name: event.target.value })} />
            </div>
            <div className="space-y-2">
              <Label htmlFor="managed-user-email">Email</Label>
              <Input id="managed-user-email" type="email" required disabled={Boolean(editing)} value={form.email}
                onChange={(event) => setForm({ ...form, email: event.target.value })} />
            </div>
            <div className="space-y-2">
              <Label htmlFor="managed-user-role">Perfil</Label>
              <select id="managed-user-role" className="flex h-10 w-full rounded-md border bg-background px-3 text-sm"
                disabled={!canManageRoles || rolesQuery.isLoading} value={form.roleId}
                onChange={(event) => setForm({ ...form, roleId: event.target.value })}>
                {!form.roleId && <option value="">Perfil padrao (consumer)</option>}
                {roleOptions.map((role) => <option key={role.id} value={role.id}>{role.name}</option>)}
              </select>
              <p className="text-xs text-muted-foreground">
                {canManageRoles ? 'Alterar o perfil substitui as roles atuais deste tenant.' :
                  'Sua conta não possui permissão para alterar perfis.'}
              </p>
            </div>
            <div className="space-y-2">
              <Label htmlFor="managed-user-status">Status</Label>
              <select id="managed-user-status" className="flex h-10 w-full rounded-md border bg-background px-3 text-sm"
                value={form.status} onChange={(event) => setForm({
                  ...form, status: event.target.value as UserForm['status'],
                })}>
                <option value="active">Ativo</option>
                <option value="inactive">Inativo</option>
              </select>
            </div>
            <p className="text-xs text-muted-foreground">Alteracoes de perfil exigem novo login do colaborador para atualizar a sessao.</p>
            </OrchestraDialogBody>
            <OrchestraDialogFooter>
              <Button type="button" variant="outline" onClick={() => setOpen(false)} disabled={mutation.isPending}>Cancelar</Button>
              <Button type="submit" disabled={mutation.isPending}>{mutation.isPending ? 'Salvando...' : 'Salvar usuário'}</Button>
            </OrchestraDialogFooter>
          </form>
        </OrchestraDialog>
      </Dialog>

      <Dialog
        open={Boolean(deleteTarget) && canRead && canManage}
        onOpenChange={value => {
          if (!value && !deleteMutation.isPending) {
            setDeleteTarget(null);
          }
        }}
      >
        <OrchestraConfirmDialog
          title="Excluir usuário"
          description={
            <>
              Tem certeza de que deseja excluir o usuário{' '}
              <strong>{deleteTarget?.name}</strong>?
              O acesso será desativado e o registro preservado
              para auditoria.
            </>
          }
          icon={<UserDeleteDialogIcon />}
          tone="danger"
          className="admin-user-delete-dialog"
        >
          <Button
            type="button"
            variant="outline"
            disabled={deleteMutation.isPending}
            onClick={() => setDeleteTarget(null)}
          >
            Cancelar
          </Button>

          <Button
            type="button"
            variant="destructive"
            disabled={
              !deleteTarget ||
              saving ||
              !canRead ||
              !canManage ||
              !session.data?.user.id ||
              deleteTarget.id === session.data.user.id
            }
            onClick={() => { void confirmRemoveUser(); }}
          >
            {deleteMutation.isPending
              ? 'Excluindo...'
              : 'Excluir usuário'}
          </Button>
        </OrchestraConfirmDialog>
      </Dialog>
    </div>
  );
}
