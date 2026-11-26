import { useEffect, useState } from "react";
import toast from "react-hot-toast";
import { useAuth } from "../auth/AuthContext";
import { apiFetch } from "../lib/api";
import type { Role, OrgMember } from "./organization_types";
import { Spinner } from "./componenets/Spinner";
import { OrganizationNameCard } from "./componenets/OrganizationNameCard";
import { AddMemberModal } from "./componenets/AddMemberModal";
import { TeamMembersCard } from "./componenets/TeamMembersCard";
import { Sidebar } from "../home/componenets/SideBar";
import { OwnerSettingsCard } from "./componenets/OwnerSettingsCard";

export const OrgSettings = () => {
  const { accessToken, user } = useAuth();
  const [orgName, setOrgName] = useState("");
  const [members, setMembers] = useState<OrgMember[]>([]);
  const [loading, setLoading] = useState(true);
  const [showAddModal, setShowAddModal] = useState(false);

  useEffect(() => {
    const load = async () => {
      try {
        const [orgRes, membersRes] = await Promise.all([
          apiFetch("/organization/us", {
            headers: { Authorization: `Bearer ${accessToken}` },
          }),
          apiFetch("/organization/users", {
            headers: { Authorization: `Bearer ${accessToken}` },
          }),
        ]);

        if (orgRes.ok) {
          const orgData = await orgRes.json();
          setOrgName(orgData.organization_name);
        }

        if (membersRes.ok) {
          setMembers(await membersRes.json());
        }
      } catch {
        toast.error("Could not load organization settings");
      } finally {
        setLoading(false);
      }
    };

    if (accessToken) load();
  }, [accessToken]);

  const currentUserRole = user?.role as Role | undefined;
  const Username = `${user?.first_name} ${user?.last_name}`;
  return (
    <div className="flex min-h-screen min-w-0 bg-slate-100">
      {/* <Sidebar userName={Username} userEmail={user.email}></Sidebar> */}

      <main className="min-w-0 flex-1 overflow-x-hidden p-4 sm:p-6 lg:p-8">
        <div className="mx-auto w-full max-w-6xl">
          <div>
            <h1 className="text-2xl font-bold text-slate-900 sm:text-3xl">
              Organization
            </h1>
            <p className="mt-1 text-sm text-slate-500">
              Manage your agency name and team members.
            </p>
          </div>

          {loading ? (
            <div className="mt-8">
              <Spinner />
            </div>
          ) : (
            <div className="mt-8 space-y-6">
              <OrganizationNameCard
                name={orgName}
                canEdit={currentUserRole === "owner"}
                accessToken={accessToken}
                onSaved={setOrgName}
              />
              <div className="w-full min-w-0 overflow-x-auto">
                <table className="w-full min-w-175">
                  <TeamMembersCard
                    members={members}
                    currentUserId={user?.id}
                    currentUserRole={currentUserRole}
                    accessToken={accessToken}
                    onAddClick={() => setShowAddModal(true)}
                    onRemoved={(id) =>
                      setMembers((prev) => prev.filter((m) => m.id !== id))
                    }
                    onRoleChanged={(id, role) =>
                      setMembers((prev) =>
                        prev.map((m) => (m.id === id ? { ...m, role } : m)),
                      )
                    }
                    onMemberChanged={(updatedMember) =>
                      setMembers((prev) =>
                        prev.map((member) =>
                          member.id === updatedMember.id
                            ? updatedMember
                            : member,
                        ),
                      )
                    }
                  />
                </table>
              </div>

              {currentUserRole === "owner" && (
                <OwnerSettingsCard accessToken={accessToken} />
              )}
            </div>
          )}
        </div>

        {showAddModal && (
          <AddMemberModal
            accessToken={accessToken}
            currentUserRole={currentUserRole}
            onClose={() => setShowAddModal(false)}
            onAdded={(member) => setMembers((prev) => [...prev, member])}
          />
        )}
      </main>
    </div>
  );
};
