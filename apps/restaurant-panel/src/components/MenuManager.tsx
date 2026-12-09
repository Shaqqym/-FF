"use client";

import { useCallback, useEffect, useState } from "react";
import { formatTRY, type PanelMenu, type PanelMenuItem } from "@uff/shared";
import { api } from "@/lib/api";
import { kurusToInput, parseTL } from "@/lib/format";
import { usePanel } from "./PanelProvider";
import { PhotoPicker } from "./PhotoPicker";

const UNCATEGORIZED = "";

/** Menü yönetimi: kategori ve ürün ekle, düzenle, sil, tükendi olarak işaretle. */
export function MenuManager() {
  const { restaurant } = usePanel();
  const [menu, setMenu] = useState<PanelMenu | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [newCategory, setNewCategory] = useState("");
  const [editingId, setEditingId] = useState<string | "new" | null>(null);
  const [newItemCategory, setNewItemCategory] = useState<string>(UNCATEGORIZED);

  const load = useCallback(() => {
    api.menu(restaurant.id).then(
      (m) => {
        setMenu(m);
        setError(null);
      },
      (e: Error) => setError(e.message),
    );
  }, [restaurant.id]);

  useEffect(load, [load]);

  async function run(fn: () => Promise<unknown>) {
    try {
      await fn();
      setError(null);
      load();
      return true;
    } catch (e) {
      setError((e as Error).message);
      return false;
    }
  }

  if (!menu) return <p className="muted">{error ?? "Yükleniyor…"}</p>;

  const sections = [
    ...menu.categories.map((c) => ({ id: c.id, name: c.name, category: c })),
    ...(menu.items.some((i) => !i.categoryId) ? [{ id: UNCATEGORIZED, name: "Kategorisiz", category: null }] : []),
  ];

  return (
    <>
      <div className="page-head row">
        <div>
          <h1>Menü</h1>
          <p className="muted">
            {menu.items.length} ürün · {menu.items.filter((i) => !i.available).length} tükendi. Değişiklikler müşteri uygulamasına hemen yansır.
            Ürünün solundaki kutuya tıklayarak fotoğraf ekleyebilirsin.
          </p>
        </div>
        <form
          className="inline-form"
          onSubmit={(e) => {
            e.preventDefault();
            void run(() => api.createCategory(restaurant.id, { name: newCategory })).then((ok) => ok && setNewCategory(""));
          }}
        >
          <input value={newCategory} onChange={(e) => setNewCategory(e.target.value)} placeholder="Yeni kategori adı" />
          <button className="primary" disabled={!newCategory.trim()}>
            + Kategori ekle
          </button>
        </form>
      </div>

      {error ? <p className="error banner">{error}</p> : null}

      {sections.length === 0 ? <p className="muted empty">Menün boş. Önce bir kategori ekle (ör. &quot;Kebaplar&quot;).</p> : null}

      {sections.map((s) => {
        const items = menu.items.filter((i) => (i.categoryId ?? UNCATEGORIZED) === s.id);
        return (
          <section key={s.id || "none"} className="card menu-section">
            <div className="section-head">
              <h2>{s.name}</h2>
              <span className="muted small">{items.length} ürün</span>
              {s.category ? (
                <span className="spacer">
                  <button
                    className="link"
                    onClick={() => {
                      const name = prompt("Kategorinin yeni adı", s.name);
                      if (name && name.trim() && name !== s.name) void run(() => api.updateCategory(s.id, { name }));
                    }}
                  >
                    Adını değiştir
                  </button>
                  <button
                    className="link danger"
                    onClick={() => {
                      if (confirm(`"${s.name}" kategorisi silinsin mi? İçindeki ürünler "Kategorisiz"e taşınır.`))
                        void run(() => api.deleteCategory(s.id));
                    }}
                  >
                    Sil
                  </button>
                </span>
              ) : null}
            </div>
            <ul className="menu-items">
              {items.map((item) =>
                editingId === item.id ? (
                  <li key={item.id}>
                    {item.imageUrl ? (
                      <div className="item-photo-edit">
                        <PhotoPicker
                          variant="thumb"
                          url={item.imageUrl}
                          alt={item.name}
                          onUpload={(blob) => api.uploadItemImage(item.id, blob).then(load)}
                        />
                        <button
                          type="button"
                          className="link danger"
                          onClick={() => {
                            if (confirm("Ürün fotoğrafı kaldırılsın mı?")) void run(() => api.removeItemImage(item.id));
                          }}
                        >
                          Fotoğrafı kaldır
                        </button>
                      </div>
                    ) : null}
                    <ItemForm
                      menu={menu}
                      initial={item}
                      onCancel={() => setEditingId(null)}
                      onSave={(input) => run(() => api.updateItem(item.id, input)).then((ok) => ok && setEditingId(null))}
                    />
                  </li>
                ) : (
                  <li key={item.id} className={`menu-item ${item.available ? "" : "soldout"}`}>
                    <PhotoPicker
                      variant="thumb"
                      url={item.imageUrl}
                      alt={item.name}
                      onUpload={(blob) => api.uploadItemImage(item.id, blob).then(load)}
                    />
                    <div className="menu-item-main">
                      <strong>{item.name}</strong>
                      {item.description ? <span className="muted small">{item.description}</span> : null}
                    </div>
                    <strong className="price">{formatTRY(item.price)}</strong>
                    <label className="switch" title="Satışta mı?">
                      <input
                        type="checkbox"
                        checked={item.available}
                        onChange={() => void run(() => api.updateItem(item.id, { available: !item.available }))}
                      />
                      <span>{item.available ? "Satışta" : "Tükendi"}</span>
                    </label>
                    <button className="link" onClick={() => setEditingId(item.id)}>
                      Düzenle
                    </button>
                    <button
                      className="link danger"
                      onClick={() => {
                        if (confirm(`"${item.name}" menüden silinsin mi?`)) void run(() => api.deleteItem(item.id));
                      }}
                    >
                      Sil
                    </button>
                  </li>
                ),
              )}
              {items.length === 0 ? <li className="muted small">Bu kategoride ürün yok.</li> : null}
            </ul>
            {editingId === "new" && newItemCategory === s.id ? (
              <ItemForm
                menu={menu}
                initial={{ categoryId: s.id || null }}
                onCancel={() => setEditingId(null)}
                onSave={(input) => run(() => api.createItem(restaurant.id, input)).then((ok) => ok && setEditingId(null))}
              />
            ) : (
              <button
                className="add-item"
                onClick={() => {
                  setNewItemCategory(s.id);
                  setEditingId("new");
                }}
              >
                + Bu kategoriye ürün ekle
              </button>
            )}
          </section>
        );
      })}
    </>
  );
}

type ItemInput = { name: string; description: string | null; price: number; categoryId: string | null };

function ItemForm({
  menu,
  initial,
  onSave,
  onCancel,
}: {
  menu: PanelMenu;
  initial: Partial<PanelMenuItem>;
  onSave: (input: ItemInput) => Promise<unknown>;
  onCancel: () => void;
}) {
  const [name, setName] = useState(initial.name ?? "");
  const [description, setDescription] = useState(initial.description ?? "");
  const [price, setPrice] = useState(initial.price ? kurusToInput(initial.price) : "");
  const [categoryId, setCategoryId] = useState(initial.categoryId ?? UNCATEGORIZED);
  const [formError, setFormError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  return (
    <form
      className="item-form"
      onSubmit={async (e) => {
        e.preventDefault();
        const kurus = parseTL(price);
        if (!name.trim()) return setFormError("Ürün adı gerekli");
        if (!kurus) return setFormError("Fiyatı TL olarak yazın, ör. 145 ya da 145,50");
        setFormError(null);
        setSaving(true);
        await onSave({ name, description: description || null, price: kurus, categoryId: categoryId || null });
        setSaving(false);
      }}
    >
      <label>
        Ürün adı
        <input value={name} onChange={(e) => setName(e.target.value)} autoFocus placeholder="ör. Adana Dürüm" />
      </label>
      <label>
        Fiyat (TL)
        <input value={price} onChange={(e) => setPrice(e.target.value)} inputMode="decimal" placeholder="ör. 145" />
      </label>
      <label>
        Kategori
        <select value={categoryId} onChange={(e) => setCategoryId(e.target.value)}>
          <option value={UNCATEGORIZED}>Kategorisiz</option>
          {menu.categories.map((c) => (
            <option key={c.id} value={c.id}>
              {c.name}
            </option>
          ))}
        </select>
      </label>
      <label className="wide">
        Açıklama (isteğe bağlı)
        <input value={description} onChange={(e) => setDescription(e.target.value)} placeholder="ör. Acılı, lavaş ekmeğinde" />
      </label>
      {formError ? <p className="error wide">{formError}</p> : null}
      <div className="form-actions wide">
        <button type="button" className="secondary-btn" onClick={onCancel}>
          Vazgeç
        </button>
        <button className="primary" disabled={saving}>
          {saving ? "Kaydediliyor…" : "Kaydet"}
        </button>
      </div>
    </form>
  );
}
