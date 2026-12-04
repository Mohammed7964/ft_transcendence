import { LandingPage } from "./landingPage/LandingPage"
import { Login } from "./auth/Login"
import { SignUp } from "./auth/SignUp"
import { Routes, Route, Navigate } from "react-router-dom";
import { NotFound } from "./Notfound/Notfound";
import { ForgotPassword } from "./auth/ForgotPassword";
import { OnboardingProtectedRoute, ProtectedRoute } from "./auth/ProtectedRout";
import { Dashboard } from "./home/Dashboard";
import { Toaster } from "react-hot-toast";
import { Booking } from "./home/booking/Booking"
import { Availability } from "./home/availibility/Availability"
import { Profile } from "./home/componenets/Profile";
import { ResetPassword } from "./auth/RestPassword";
import { ChangePassword } from "./auth/ChangePassword";
import { Crm } from "./home/crm/crm";
import { OrgSettings } from "./organization/OrganizationSettings";
import { TwoFactor } from "./auth/TwoFactor";
import { Onboarding } from "./auth/Onboarding";
import { Properties } from "./home/properties/Properties"
import { PropertyDetail } from "./home/properties/PropertyDetail"
import { PropertyForm } from "./home/properties/PropertyForm"
import { WhatsAppSession } from "./home/whatsapp/WhatsAppSession";
import { PrivacyPolicy } from "./landingPage/components/PrivacyPolicy";
import { TermsOfService } from "./landingPage/components/TermsOfService";
import { Knowledge } from "./home/knowledge/Knowledge";
function App() {


  return (
    <>
      <Toaster />
      <Routes>
        <Route path="/" element={<LandingPage />} />
        <Route path="/sign-up" element={<SignUp />} />
        <Route path="/login" element={<Login />} />
        <Route path="/two-factor" element={<TwoFactor />} />
        <Route path="/forgot-password" element={<ForgotPassword />} />
        <Route path="/reset-password" element={<ResetPassword />} />
        <Route path="privacy-policy" element={<PrivacyPolicy/>} /> 
       
          <Route path="terms-of-service" element={<TermsOfService/>} /> 
        <Route element={<OnboardingProtectedRoute />}>
          <Route path="/onboarding" element={<Onboarding />} />
        </Route>
        <Route path="*" element={<NotFound />} />
        <Route element={<ProtectedRoute />}>
          <Route path="/dashboard" element={<Navigate to="/crm-dashboard" replace />} />
          <Route path="/crm-dashboard" element={<Dashboard><Crm /></Dashboard>} />
          <Route path="/whatsapp" element={<Dashboard><WhatsAppSession /></Dashboard>} />
          <Route path="/knowledge" element={<Dashboard><Knowledge /></Dashboard>} />
          <Route
            path="/booking"
            element={<Dashboard><Booking /></Dashboard>}
          />

          <Route
            path="/availability"
            element={<Dashboard><Availability /></Dashboard>}
          />
          <Route path="/me" element={<Dashboard> <Profile /></Dashboard>} />
          <Route path="/change-password" element={<ChangePassword />} />
          <Route path="/organization" element={<Dashboard><OrgSettings /> </Dashboard>} />
          <Route path="/properties" element={<Dashboard><Properties /></Dashboard>} />
          {/* key: new and edit use the same component; a different key makes React start with a fresh, empty form */}
          <Route path="/properties/new" element={<Dashboard><PropertyForm key="new" /></Dashboard>} />
          <Route path="/properties/:id" element={<Dashboard><PropertyDetail /></Dashboard>} />
          <Route path="/properties/:id/edit" element={<Dashboard><PropertyForm key="edit" /></Dashboard>} />
        </Route>
      </Routes>


    </>
  )
}

export default App
