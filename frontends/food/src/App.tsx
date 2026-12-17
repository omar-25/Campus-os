import { signInUrl, useSession, type User } from '@campus-os/web-session';
import { useEffect } from 'react';
import { Navigate, Outlet, Route, Routes, useLocation } from 'react-router';
import { CartProvider } from './cart';
import { Shell } from './components/Shell';
import { leave } from './leave';
import { Checkout } from './pages/Checkout';
import { ManageShop } from './pages/manage/ManageShop';
import { ManageShops } from './pages/manage/ManageShops';
import { MenuEditor } from './pages/manage/MenuEditor';
import { OrderBoard } from './pages/manage/OrderBoard';
import { ShopSettings } from './pages/manage/ShopSettings';
import { MyOrders } from './pages/MyOrders';
import { OrderPage } from './pages/OrderPage';
import { ShopMenu } from './pages/ShopMenu';
import { Shops } from './pages/Shops';
import { canManage, canOrder } from './roles';

/** The router's basename: this frontend is served under /food/. */
export const BASENAME = '/food';

/**
 * Signing in is the auth frontend's job: send signed-out users there, and
 * have it bring them back to this page afterwards.
 */
function SignedInOnly() {
  const { session } = useSession();
  const { pathname, search } = useLocation();

  useEffect(() => {
    if (!session) leave.to(signInUrl(`${BASENAME}${pathname}${search}`));
  }, [session, pathname, search]);

  if (!session) return null;
  return (
    <CartProvider key={session.user.id} userId={session.user.id}>
      <Shell user={session.user} />
    </CartProvider>
  );
}

/** Hides pages only. The food service checks the role on every request. */
function Only({ allow }: { allow: (user: User) => boolean }) {
  const { session } = useSession();
  return session && allow(session.user) ? (
    <Outlet />
  ) : (
    <Navigate to="/" replace />
  );
}

function Home() {
  const { session } = useSession();
  if (!session) return null;
  if (canOrder(session.user)) return <Navigate to="/shops" replace />;
  if (canManage(session.user)) return <Navigate to="/manage" replace />;
  return (
    <>
      <h1>Food</h1>
      <p className="notice">
        Ordering is for students, and managing shops is for restaurant staff.
        Your account has neither role.
      </p>
    </>
  );
}

export function App() {
  return (
    <Routes>
      <Route element={<SignedInOnly />}>
        <Route index element={<Home />} />
        <Route element={<Only allow={canOrder} />}>
          <Route path="shops" element={<Shops />} />
          <Route path="shops/:shopId" element={<ShopMenu />} />
          <Route path="checkout" element={<Checkout />} />
          <Route path="orders" element={<MyOrders />} />
        </Route>
        {/* Students follow their own orders; staff may open any of their shop's. */}
        <Route path="orders/:orderId" element={<OrderPage />} />
        <Route element={<Only allow={canManage} />}>
          <Route path="manage" element={<ManageShops />} />
          <Route path="manage/:shopId" element={<ManageShop />}>
            <Route index element={<OrderBoard />} />
            <Route path="menu" element={<MenuEditor />} />
            <Route path="settings" element={<ShopSettings />} />
          </Route>
        </Route>
        <Route path="*" element={<Navigate to="/" replace />} />
      </Route>
    </Routes>
  );
}
