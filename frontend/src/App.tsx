import { BrowserRouter, Navigate, Route, Routes } from 'react-router-dom';
import { AuthProvider } from './context/AuthContext';
import { ProtectedRoute } from './components/ProtectedRoute';
import { WelcomePage } from './pages/WelcomePage';
import { PortalAuthPage } from './pages/PortalAuthPage';
import { OnboardingPage } from './pages/OnboardingPage';
import { FarmerDashboard } from './pages/Dashboards';
import { BuyerDashboard } from './pages/BuyerDashboard';
import { ConsumerDashboard } from './pages/ConsumerDashboard';
import { GuestExplorePage } from './pages/GuestExplorePage';
import { PublicFarmTraceability } from './pages/PublicFarmTraceability';

export function App() {
  return (
    <AuthProvider>
      <BrowserRouter>
        <Routes>
          <Route path="/" element={<WelcomePage />} />
          <Route path="/explore" element={<GuestExplorePage />} />
          <Route path="/traceability/:farmPublicId" element={<PublicFarmTraceability />} />

          {/* Farmer Portal */}
          <Route path="/farmer/login" element={<PortalAuthPage portal="FARMER" mode="login" />} />
          <Route path="/farmer/register" element={<PortalAuthPage portal="FARMER" mode="register" />} />
          <Route path="/farmer/forgot-password" element={<PortalAuthPage portal="FARMER" mode="forgot" />} />
          <Route path="/farmer/reset-password" element={<PortalAuthPage portal="FARMER" mode="reset" />} />
          <Route path="/farmer/verify-email" element={<PortalAuthPage portal="FARMER" mode="verify" />} />
          <Route
            path="/farmer/onboarding"
            element={
              <ProtectedRoute allowedRole="FARMER" requireOnboarding={false}>
                <OnboardingPage role="FARMER" />
              </ProtectedRoute>
            }
          />
          <Route
            path="/farmer/dashboard/*"
            element={
              <ProtectedRoute allowedRole="FARMER">
                <FarmerDashboard />
              </ProtectedRoute>
            }
          />

          {/* Business Buyer Portal */}
          <Route path="/buyer/login" element={<PortalAuthPage portal="BUYER" mode="login" />} />
          <Route path="/buyer/register" element={<PortalAuthPage portal="BUYER" mode="register" />} />
          <Route path="/buyer/forgot-password" element={<PortalAuthPage portal="BUYER" mode="forgot" />} />
          <Route path="/buyer/reset-password" element={<PortalAuthPage portal="BUYER" mode="reset" />} />
          <Route path="/buyer/verify-email" element={<PortalAuthPage portal="BUYER" mode="verify" />} />
          <Route
            path="/buyer/onboarding"
            element={
              <ProtectedRoute allowedRole="BUYER" requireOnboarding={false}>
                <OnboardingPage role="BUYER" />
              </ProtectedRoute>
            }
          />
          <Route
            path="/buyer/dashboard/*"
            element={
              <ProtectedRoute allowedRole="BUYER">
                <BuyerDashboard />
              </ProtectedRoute>
            }
          />

          {/* Consumer Portal */}
          <Route path="/consumer/login" element={<PortalAuthPage portal="CONSUMER" mode="login" />} />
          <Route path="/consumer/register" element={<PortalAuthPage portal="CONSUMER" mode="register" />} />
          <Route path="/consumer/forgot-password" element={<PortalAuthPage portal="CONSUMER" mode="forgot" />} />
          <Route path="/consumer/reset-password" element={<PortalAuthPage portal="CONSUMER" mode="reset" />} />
          <Route path="/consumer/verify-email" element={<PortalAuthPage portal="CONSUMER" mode="verify" />} />
          <Route
            path="/consumer/onboarding"
            element={
              <ProtectedRoute allowedRole="CONSUMER" requireOnboarding={false}>
                <OnboardingPage role="CONSUMER" />
              </ProtectedRoute>
            }
          />
          <Route
            path="/consumer/dashboard/*"
            element={
              <ProtectedRoute allowedRole="CONSUMER">
                <ConsumerDashboard />
              </ProtectedRoute>
            }
          />

          {/* Fallback */}
          <Route path="*" element={<Navigate to="/" replace />} />
        </Routes>
      </BrowserRouter>
    </AuthProvider>
  );
}

export default App;
