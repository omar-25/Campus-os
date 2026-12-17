import { useSession } from '@campus-os/web-session';
import { useState, type FormEvent } from 'react';
import {
  api,
  type ApiError,
  type MenuItem,
  type MenuItemInput,
} from '../../api';
import { ErrorNotice, Money, Time } from '../../components/Bits';
import { Field } from '../../components/Field';
import { parsePounds, toPoundsText } from '../../money';
import { useManagedShop } from './ManageShop';

export function MenuEditor() {
  const { shop, reload } = useManagedShop();
  const { withToken } = useSession();
  const [editing, setEditing] = useState<string | null>(null);
  const [error, setError] = useState('');

  async function run(call: (token: string) => Promise<unknown>) {
    setError('');
    try {
      await withToken(call);
      await reload();
      return true;
    } catch (err) {
      setError((err as ApiError).message);
      return false;
    }
  }

  return (
    <>
      <ErrorNotice error={error} />
      <ul className="menu-list">
        {shop.menu.map((item) =>
          editing === item.id ? (
            <li key={item.id} className="menu-item-editing">
              <MenuItemForm
                item={item}
                submitLabel="Save"
                onCancel={() => setEditing(null)}
                onSubmit={async (input) => {
                  const saved = await run((token) =>
                    api.updateMenuItem(shop.id, item.id, input, token),
                  );
                  if (saved) setEditing(null);
                }}
              />
            </li>
          ) : (
            <li
              key={item.id}
              className={`menu-item ${item.available ? '' : 'is-off'}`}
            >
              <div className="menu-item-text">
                <strong>{item.name}</strong>
                {item.description && (
                  <span className="muted">{item.description}</span>
                )}
                <span className="small muted">
                  {item.available ? 'On the menu' : 'Hidden from students'}
                  {item.onOffer && (
                    <>
                      {' · '}Offer
                      {item.offerEndsAt && (
                        <>
                          {' '}
                          until <Time at={item.offerEndsAt} withDate />
                        </>
                      )}
                    </>
                  )}
                </span>
              </div>
              <div className="price">
                {item.onOffer && (
                  <s className="muted">
                    <Money amount={item.regularPrice} />
                  </s>
                )}
                <Money amount={item.price} />
              </div>
              <div className="row">
                <button
                  className="button button-outline button-small"
                  onClick={() =>
                    void run((token) =>
                      api.updateMenuItem(
                        shop.id,
                        item.id,
                        { available: !item.available },
                        token,
                      ),
                    )
                  }
                >
                  {item.available ? 'Hide' : 'Show'}
                </button>
                <button
                  className="button button-outline button-small"
                  onClick={() => setEditing(item.id)}
                >
                  Edit
                </button>
                <button
                  className="button button-outline button-small"
                  onClick={() => {
                    if (window.confirm(`Delete ${item.name} from the menu?`)) {
                      void run((token) =>
                        api.deleteMenuItem(shop.id, item.id, token),
                      );
                    }
                  }}
                >
                  Delete
                </button>
              </div>
            </li>
          ),
        )}
      </ul>
      <section className="card form-card">
        <h2>Add an item</h2>
        <MenuItemForm
          key={shop.menu.length}
          submitLabel="Add to menu"
          onSubmit={async (input) => {
            await run((token) => api.addMenuItem(shop.id, input, token));
          }}
        />
      </section>
    </>
  );
}

interface MenuItemFormProps {
  item?: MenuItem;
  submitLabel: string;
  onSubmit: (input: MenuItemInput) => Promise<void>;
  onCancel?: () => void;
}

/** datetime-local wants local time without a zone. */
function toLocalInput(iso: string | null) {
  if (!iso) return '';
  const date = new Date(iso);
  return new Date(date.getTime() - date.getTimezoneOffset() * 60_000)
    .toISOString()
    .slice(0, 16);
}

function MenuItemForm({
  item,
  submitLabel,
  onSubmit,
  onCancel,
}: MenuItemFormProps) {
  const [name, setName] = useState(item?.name ?? '');
  const [description, setDescription] = useState(item?.description ?? '');
  const [price, setPrice] = useState(
    item ? toPoundsText(item.regularPrice) : '',
  );
  const [offerPrice, setOfferPrice] = useState(
    item?.onOffer ? toPoundsText(item.price) : '',
  );
  const [offerEnds, setOfferEnds] = useState(
    toLocalInput(item?.onOffer ? item.offerEndsAt : null),
  );
  const [available, setAvailable] = useState(item?.available ?? true);
  const [busy, setBusy] = useState(false);

  const priceValue = parsePounds(price);
  const offerValue = offerPrice.trim() ? parsePounds(offerPrice) : null;
  const priceError =
    price && priceValue === null ? 'Enter a price like 35 or 35.50' : undefined;
  const offerError =
    offerPrice.trim() && offerValue === null
      ? 'Enter a price like 30 or 29.50'
      : offerValue !== null && priceValue !== null && offerValue >= priceValue
        ? 'The offer must cost less than the regular price'
        : undefined;
  const endsError =
    offerEnds && new Date(offerEnds).getTime() <= Date.now()
      ? 'Pick a time in the future'
      : undefined;

  async function submit(event: FormEvent) {
    event.preventDefault();
    if (priceValue === null || priceError || offerError || endsError) return;
    setBusy(true);
    await onSubmit({
      name: name.trim(),
      description: description.trim(),
      price: priceValue,
      available,
      offer:
        offerValue === null
          ? null
          : {
              price: offerValue,
              endsAt: offerEnds ? new Date(offerEnds).toISOString() : null,
            },
    });
    setBusy(false);
  }

  return (
    <form className="menu-form" onSubmit={submit}>
      <Field
        label="Name"
        required
        maxLength={100}
        value={name}
        onChange={(e) => setName(e.target.value)}
      />
      <Field
        label="Description"
        maxLength={500}
        value={description}
        onChange={(e) => setDescription(e.target.value)}
      />
      <div className="form-row">
        <Field
          label="Price (EGP)"
          required
          inputMode="decimal"
          value={price}
          error={priceError}
          onChange={(e) => setPrice(e.target.value)}
        />
        <Field
          label="Offer price (EGP)"
          inputMode="decimal"
          hint="Leave empty for no offer"
          value={offerPrice}
          error={offerError}
          onChange={(e) => setOfferPrice(e.target.value)}
        />
        <Field
          label="Offer ends"
          type="datetime-local"
          hint="Optional"
          disabled={!offerPrice.trim()}
          value={offerEnds}
          error={endsError}
          onChange={(e) => setOfferEnds(e.target.value)}
        />
      </div>
      <label className="check">
        <input
          type="checkbox"
          checked={available}
          onChange={(e) => setAvailable(e.target.checked)}
        />
        Students can order it
      </label>
      <div className="row">
        <button className="button" disabled={busy}>
          {busy ? 'Saving…' : submitLabel}
        </button>
        {onCancel && (
          <button
            type="button"
            className="button button-outline"
            onClick={onCancel}
            disabled={busy}
          >
            Cancel
          </button>
        )}
      </div>
    </form>
  );
}
