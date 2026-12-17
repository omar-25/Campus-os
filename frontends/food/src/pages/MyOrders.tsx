import { Link } from 'react-router';
import { api } from '../api';
import { LoadState, Money, StatusBadge, Time } from '../components/Bits';
import { useLoad } from '../use-load';

export function MyOrders() {
  const orders = useLoad((token) => api.listMyOrders(token), []);
  return (
    <>
      <h1>My orders</h1>
      <LoadState loading={orders.loading} error={orders.error}>
        {orders.data?.length === 0 && (
          <p className="muted">
            No orders yet. <Link to="/shops">Order something</Link>.
          </p>
        )}
        <ul className="order-list">
          {orders.data?.map((order) => (
            <li key={order.id}>
              <Link className="order-row" to={`/orders/${order.id}`}>
                <span className="order-row-main">
                  <strong>{order.shopName}</strong>
                  <span className="muted">
                    <Time at={order.createdAt} withDate /> ·{' '}
                    {order.lines.reduce((n, l) => n + l.quantity, 0)} items
                  </span>
                </span>
                <Money amount={order.total} />
                <StatusBadge status={order.status} />
              </Link>
            </li>
          ))}
        </ul>
      </LoadState>
    </>
  );
}
