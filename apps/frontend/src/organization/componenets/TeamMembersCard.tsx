import { useState } from "react";
import { Plus, Search } from "lucide-react";
import toast from "react-hot-toast";

import { apiFetch } from "../../lib/api";
import type { Role, OrgMember } from "../organization_types";
import { ROLE_OPTIONS } from "../organization_types";

import { RoleBadge } from "../componenets/RoleBadge";
import { Initials } from "../componenets/Initials";

export const TeamMembersCard = ({
  members,
  currentUserId,
  currentUserRole,
  accessToken,
  onRemoved,
  onRoleChanged,
  onAddClick,
  onMemberChanged,
}: {
  members: OrgMember[];
  currentUserId?: string;
  currentUserRole?: Role;
  accessToken: string | null;
  onRemoved: (id: string) => void;
  onRoleChanged: (id: string, role: Role) => void;
  onAddClick: () => void;
  onMemberChanged: (member: OrgMember) => void;
}) => {
  const isOwner = currentUserRole === "owner";
  const isModerator = currentUserRole === "moderator";
  const canAdd = isOwner || isModerator;
  const [removingId, setRemovingId] = useState<string>();
  const [editingId, setEditingId] = useState<string>();
  const [savingId, setSavingId] = useState<string>();
  const [editForm, setEditForm] = useState({ firstName: "", lastName: "", phone: "" });
  const [search, setSearch] = useState("");

  const filteredMembers = members.filter((member) => {
    const text = `${member.first_name} ${member.last_name} ${member.role}`.toLowerCase();
    return text.includes(search.trim().toLowerCase());
  });

  const canChangeRole = (member: OrgMember) => {
    if (!isOwner) return false;
    return member.id !== currentUserId && member.role !== "owner";
  };

  const canRemoveMember = (member: OrgMember) =>
    isOwner && member.id !== currentUserId && member.role !== "owner";

  const handleRoleChange = async (member: OrgMember, role: Role) => {
    try {
      const res = await apiFetch(`/organization/users/${member.id}/role`, {
        method: "PATCH",
        headers: {
          Authorization: `Bearer ${accessToken}`,
          "Content-Type": "application/json",
        },
        body: JSON.stringify({ role }),
      });

      if (!res.ok) {
        toast.error("Could not update this member's role");
        return;
      }

      onRoleChanged(member.id, role);
      toast.success("Role updated");
    } catch (error) {
      if (error instanceof Error) {
        toast.error(error.message);
        return;
      }
      toast.error("Something went wrong. Please try again.");
    }
  };

  const handleRemove = async (member: OrgMember) => {
    const confirmed = window.confirm(
      `Remove ${member.first_name} ${member.last_name} from your agency?`,
    );
    if (!confirmed) return;

    setRemovingId(member.id);
    try {
      const res = await apiFetch(`/organization/users/${member.id}`, {
        method: "DELETE",
        headers: { Authorization: `Bearer ${accessToken}` },
      });

      if (!res.ok) {
        toast.error("Could not remove this team member");
        return;
      }
      onRemoved(member.id);
      toast.success("Team member removed");
    } catch {
      toast.error("Something went wrong. Please try again.");
    } finally {
      setRemovingId(undefined);
    }
  };

  const handleEditSubmit = async (member: OrgMember) => {
    setSavingId(member.id);

    try {
      const res = await apiFetch(`/organization/users/${member.id}`, {
        method: "PATCH",
        headers: {
          Authorization: `Bearer ${accessToken}`,
          "Content-Type": "application/json",
        },
        body: JSON.stringify({
          firstName: editForm.firstName,
          lastName: editForm.lastName,
          phone: editForm.phone,
        }),
      });

      if (!res.ok) {
        toast.error("Could not update member details");
        return;
      }

      onMemberChanged({
        ...member,
        first_name: editForm.firstName,
        last_name: editForm.lastName,
        phone: editForm.phone,
      });
      setEditingId(undefined);
      toast.success("Member details updated");
    } catch {
      toast.error("Something went wrong. Please try again.");
    } finally {
      setSavingId(undefined);
    }
  };

  return (
    <div className="w-full min-w-0 rounded-2xl bg-white p-4 shadow-sm sm:rounded-3xl sm:p-6">
      <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h2 className="font-semibold text-slate-900">Team members</h2>
          <p className="mt-1 text-xs text-slate-500">
            {filteredMembers.length} of {members.length} members shown
          </p>
        </div>

        {canAdd && (
          <button
            onClick={onAddClick}
            className="flex w-full shrink-0 items-center justify-center gap-2 rounded-full bg-primary px-5 py-3 text-sm font-semibold text-white hover:bg-primary-dark sm:w-auto"
          >
            <Plus size={18} />
            Add member
          </button>
        )}
      </div>

      <div className="mt-5">
        <div className="relative w-full sm:w-80">
          <Search
            size={16}
            className="pointer-events-none absolute left-4 top-3.5 text-slate-400"
          />
          <input
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search name or role..."
            className="w-full rounded-full border border-slate-200 bg-slate-50 py-3 pl-10 pr-4 text-sm outline-none focus:border-primary focus:bg-white"
          />
        </div>
      </div>

      {/* The only horizontal scroll container. Actions column is sticky inside it. */}
      <div className="mt-5 w-full overflow-x-auto rounded-2xl border border-slate-100">
        <table className="w-full min-w-160 text-left">
          <thead className="bg-slate-50">
            <tr>
              <th
                scope="col"
                className="px-4 py-3 text-left text-xs font-semibold uppercase tracking-wide text-slate-500"
              >
                Member
              </th>
              <th
                scope="col"
                className="px-4 py-3 text-left text-xs font-semibold uppercase tracking-wide text-slate-500"
              >
                Role
              </th>
              <th
                scope="col"
                className="px-4 py-3 text-left text-xs font-semibold uppercase tracking-wide text-slate-500"
              >
                Phone
              </th>
              <th
                scope="col"
                className="sticky right-0 bg-slate-50 px-4 py-3 text-right text-xs font-semibold uppercase tracking-wide text-slate-500"
              >
                Actions
              </th>
            </tr>
          </thead>

          <tbody className="divide-y divide-slate-100 bg-white">
            {filteredMembers.map((member) => {
              const isSelf = member.id === currentUserId;
              const isEditing = editingId === member.id;
              const canEditMember = isOwner && !isSelf && member.role !== "owner";

              return (
                <tr key={member.id}>
                  <td className="px-4 py-3">
                    {isEditing ? (
                      <div className="grid min-w-48 grid-cols-1 gap-2 xl:grid-cols-2">
                        <input
                          value={editForm.firstName}
                          onChange={(event) =>
                            setEditForm({ ...editForm, firstName: event.target.value })
                          }
                          placeholder="First name"
                          className="w-full min-w-0 rounded-lg border border-slate-300 px-2.5 py-2 text-sm outline-none focus:border-primary"
                        />
                        <input
                          value={editForm.lastName}
                          onChange={(event) =>
                            setEditForm({ ...editForm, lastName: event.target.value })
                          }
                          placeholder="Last name"
                          className="w-full min-w-0 rounded-lg border border-slate-300 px-2.5 py-2 text-sm outline-none focus:border-primary"
                        />
                      </div>
                    ) : (
                      <div className="flex items-center gap-3">
                        <Initials
                          firstName={member.first_name}
                          lastName={member.last_name}
                        />
                        <p className="text-sm font-semibold text-slate-900">
                          {member.first_name} {member.last_name}
                          {isSelf && (
                            <span className="ml-1.5 text-xs font-normal text-slate-400">
                              (you)
                            </span>
                          )}
                        </p>
                      </div>
                    )}
                  </td>

                  <td className="px-4 py-3">
                    {canChangeRole(member) ? (
                      <select
                        value={member.role}
                        onChange={(event) =>
                          handleRoleChange(member, event.target.value as Role)
                        }
                        className="rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-xs font-medium text-slate-700"
                      >
                        {ROLE_OPTIONS.map((option) => (
                          <option key={option.value} value={option.value}>
                            {option.label}
                          </option>
                        ))}
                      </select>
                    ) : (
                      <RoleBadge role={member.role} />
                    )}
                  </td>

                  <td className="px-4 py-3">
                    {isEditing ? (
                      <input
                        value={editForm.phone}
                        onChange={(event) =>
                          setEditForm({ ...editForm, phone: event.target.value })
                        }
                        placeholder="+212..."
                        className="w-full min-w-32 rounded-lg border border-slate-300 px-2.5 py-2 text-sm outline-none focus:border-primary"
                      />
                    ) : (
                      <span className="whitespace-nowrap text-sm text-slate-600">
                        {member.phone || "—"}
                      </span>
                    )}
                  </td>

                  <td className="sticky right-0 bg-white px-4 py-3 text-right shadow-[-8px_0_8px_-8px_rgba(0,0,0,0.08)]">
                    <div className="flex justify-end gap-3 whitespace-nowrap">
                      {canEditMember && isEditing && (
                        <button
                          type="button"
                          onClick={() => {
                            void handleEditSubmit(member);
                          }}
                          disabled={savingId === member.id}
                          className="text-sm font-semibold text-primary disabled:opacity-50"
                        >
                          {savingId === member.id ? "Saving..." : "Save"}
                        </button>
                      )}
                      {canEditMember && isEditing && (
                        <button
                          type="button"
                          onClick={() => setEditingId(undefined)}
                          className="text-sm font-medium text-slate-500"
                        >
                          Cancel
                        </button>
                      )}
                      {canEditMember && !isEditing && (
                        <button
                          type="button"
                          onClick={() => {
                            setEditingId(member.id);
                            setEditForm({
                              firstName: member.first_name,
                              lastName: member.last_name,
                              phone: member.phone,
                            });
                          }}
                          className="text-sm font-semibold text-primary"
                        >
                          Edit
                        </button>
                      )}
                      {canRemoveMember(member) && (
                        <button
                          onClick={() => handleRemove(member)}
                          disabled={removingId === member.id}
                          className="text-sm font-medium text-red-600 disabled:opacity-50"
                        >
                          {removingId === member.id ? "Removing..." : "Remove"}
                        </button>
                      )}
                    </div>
                  </td>
                </tr>
              );
            })}

            {filteredMembers.length === 0 && (
              <tr>
                <td
                  colSpan={4}
                  className="py-8 text-center text-sm text-slate-500"
                >
                  No team members found.
                </td>
              </tr>
            )}
          </tbody>
        </table>
      </div>
    </div>
  );
};
