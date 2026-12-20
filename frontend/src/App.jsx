import { Navigate, Route, Routes } from 'react-router-dom';
import { useAuth, homeFor } from './auth/AuthContext';
import ProtectedRoute from './auth/ProtectedRoute';
import Layout from './components/Layout';
import { Spinner } from './components/ui';

import Landing from './pages/Landing';
import Login from './pages/auth/Login';
import Register from './pages/auth/Register';

import Marketplace from './pages/customer/Marketplace';
import ListingDetail from './pages/customer/ListingDetail';
import MyOrders from './pages/customer/MyOrders';
import CommunityApply from './pages/customer/CommunityApply';

import DonationFeed from './pages/charity/DonationFeed';
import MyClaims from './pages/charity/MyClaims';
import PendingApproval from './pages/charity/PendingApproval';

import Dashboard from './pages/business/Dashboard';
import CreateListing from './pages/business/CreateListing';
import MyListings from './pages/business/MyListings';
import PickupVerify from './pages/business/PickupVerify';
import Activity from './pages/business/Activity';
import Agreement from './pages/business/Agreement';

import AdminDashboard from './pages/admin/AdminDashboard';
import Users from './pages/admin/Users';
import AllListings from './pages/admin/AllListings';

const guard = (roles, el) => <ProtectedRoute roles={roles}>{el}</ProtectedRoute>;

export default function App() {
  const { user, loading } = useAuth();
  if (loading) return <Spinner full />;

  return (
    <Routes>
      <Route path="/" element={user ? <Navigate to={homeFor(user)} replace /> : <Landing />} />
      <Route path="/login" element={user ? <Navigate to={homeFor(user)} replace /> : <Login />} />
      <Route path="/register" element={user ? <Navigate to={homeFor(user)} replace /> : <Register />} />

      <Route element={guard(['CUSTOMER'], <Layout />)}>
        <Route path="/customer" element={<Marketplace />} />
        <Route path="/customer/listings/:id" element={<ListingDetail />} />
        <Route path="/customer/orders" element={<MyOrders />} />
        <Route path="/customer/community" element={<CommunityApply />} />
      </Route>

      <Route path="/charity/pending" element={guard(['CHARITY'], <PendingApproval />)} />
      <Route element={guard(['CHARITY'], <Layout />)}>
        <Route path="/charity" element={<DonationFeed />} />
        <Route path="/charity/claims" element={<MyClaims />} />
      </Route>

      <Route element={guard(['BUSINESS'], <Layout />)}>
        <Route path="/business" element={<Dashboard />} />
        <Route path="/business/new" element={<CreateListing />} />
        <Route path="/business/listings" element={<MyListings />} />
        <Route path="/business/pickup" element={<PickupVerify />} />
        <Route path="/business/activity" element={<Activity />} />
        <Route path="/business/agreement" element={<Agreement />} />
      </Route>

      <Route element={guard(['ADMIN'], <Layout />)}>
        <Route path="/admin" element={<AdminDashboard />} />
        <Route path="/admin/users" element={<Users />} />
        <Route path="/admin/listings" element={<AllListings />} />
      </Route>

      <Route path="*" element={<Navigate to="/" replace />} />
    </Routes>
  );
}
