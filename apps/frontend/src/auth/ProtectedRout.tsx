import { Navigate, Outlet } from "react-router-dom";
import { useAuth } from "./AuthContext"

export const Loading = () => {
  return (
    <div className="flex min-h-screen items-center justify-center bg-white">
      <div className="flex flex-col items-center gap-3">
        <div className="h-8 w-8 animate-spin rounded-full border-2 border-slate-200 border-t-blue-600" />
        <p className="text-sm text-slate-500">Loading...</p>
      </div>
    </div>
  );
};
export const ProtectedRoute = () => {
  const { accessToken, isLoading,user } = useAuth();

  if (isLoading) return <div><Loading/></div>; 

  if (!accessToken) return <Navigate to="/login" replace />;

  if(!user?.organization_id)
    return <Navigate to="/onboarding" replace />;
  return <Outlet />;
};
export const OnboardingProtectedRoute = () => {
  const { isLoading, user } = useAuth();

  if (isLoading) return <Loading />;
  if (!user) return <Navigate to="/login" replace />;
  if (user.organization_id) return <Navigate to="/dashboard" replace />;
  return <Outlet />;
};