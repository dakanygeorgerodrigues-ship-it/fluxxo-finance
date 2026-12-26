import { Pencil, Plus, Trash2 } from 'lucide-react';
import { useMemo, useState, type FormEvent } from 'react';
import { IconGlyph } from '../components/IconGlyph';
import { Modal } from '../components/Modal';
import { useFinance } from '../context/FinanceContext';
import { AVAILABLE_ICON_NAMES, COLOR_PALETTE } from '../lib/defaults';
import { formatUserFriendlyFirestoreError } from '../lib/firebase';
import { removeCategory, saveCategory } from '../lib/financeService';
import type { Category, CategoryKind } from '../types/finance';

export function CategoriesView() {
  const { user, categories, notify } = useFinance();
  const [kindTab, setKindTab] = useState<CategoryKind>('expense');
  const [modalOpen, setModalOpen] = useState(false);
  const [editing, setEditing] = useState<Category | null>(null);
  const [name, setName] = useState('');
  const [kind, setKind] = useState<CategoryKind>('expense');
  const [color, setColor] = useState(COLOR_PALETTE[0]);
  const [icon, setIcon] = useState('tag');
  const [subsInput, setSubsInput] = useState('');
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');

  const filtered = useMemo(
    () => categories.filter((c) => c.kind === kindTab).sort((a, b) => a.name.localeCompare(b.name)),
    [categories, kindTab],
  );

  const openCreate = () => {
    setEditing(null);
    setName('');
    setKind(kindTab);
    setColor(COLOR_PALETTE[0]);
    setIcon('tag');
    setSubsInput('');
    setError('');
    setModalOpen(true);
  };

  const openEdit = (cat: Category) => {
    setEditing(cat);
    setName(cat.name);
    setKind(cat.kind);
    setColor(cat.color);
    setIcon(cat.icon);
    setSubsInput(cat.subcategories.join(', '));
    setError('');
    setModalOpen(true);
  };

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    if (!user) return;
    if (!name.trim()) {
      setError('Informe o nome da categoria.');
      return;
    }
    setSaving(true);
    try {
      const subcategories = subsInput
        .split(',')
        .map((s) => s.trim())
        .filter(Boolean);
      await saveCategory(
        user.uid,
        {
          name: name.trim(),
          kind,
          color,
          icon,
          subcategories,
          archived: editing ? editing.archived : false,
        },
        editing?.id,
      );
      notify(editing ? 'Categoria atualizada.' : 'Categoria criada.');
      setModalOpen(false);
    } catch (err) {
      setError(formatUserFriendlyFirestoreError(err));
    } finally {
      setSaving(false);
    }
  };

  const inputCls =
    'w-full px-3 py-2 text-sm bg-white dark:bg-slate-950 border border-slate-300 dark:border-slate-700 rounded-lg text-slate-900 dark:text-slate-100 outline-none focus:border-emerald-700 dark:focus:border-emerald-500';
  const labelCls = 'block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1.5';

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div className="inline-flex items-center gap-1 p-1 bg-slate-100 dark:bg-slate-800 rounded-lg">
          <button
            type="button"
            onClick={() => setKindTab('expense')}
            className={`px-4 py-1.5 text-xs font-medium rounded-md cursor-pointer ${
              kindTab === 'expense'
                ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 shadow-xs'
                : 'text-slate-600 dark:text-slate-400'
            }`}
          >
            Despesas
          </button>
          <button
            type="button"
            onClick={() => setKindTab('income')}
            className={`px-4 py-1.5 text-xs font-medium rounded-md cursor-pointer ${
              kindTab === 'income'
                ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 shadow-xs'
                : 'text-slate-600 dark:text-slate-400'
            }`}
          >
            Receitas
          </button>
        </div>
        <button
          type="button"
          onClick={openCreate}
          className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold fluxo-gradient-btn rounded-lg cursor-pointer"
        >
          <Plus className="w-3.5 h-3.5" />
          Nova categoria
        </button>
      </div>

      <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-4">
        {filtered.map((cat) => (
          <div
            key={cat.id}
            className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-5"
          >
            <div className="flex items-start justify-between gap-3">
              <div className="flex items-center gap-3 min-w-0">
                <span
                  className="w-9 h-9 rounded-lg flex items-center justify-center text-white shrink-0"
                  style={{ backgroundColor: cat.color }}
                >
                  <IconGlyph name={cat.icon} />
                </span>
                <div className="min-w-0">
                  <h3 className="font-display text-sm font-semibold text-slate-900 dark:text-slate-100 truncate">
                    {cat.name}
                  </h3>
                  <p className="text-xs text-slate-500 dark:text-slate-400">
                    {cat.subcategories.length} subcategoria(s)
                  </p>
                </div>
              </div>
              <div className="flex items-center gap-1 shrink-0">
                <button
                  type="button"
                  onClick={() => openEdit(cat)}
                  aria-label={`Editar ${cat.name}`}
                  className="p-1.5 text-slate-400 hover:text-slate-900 dark:hover:text-slate-100 rounded-md cursor-pointer"
                >
                  <Pencil className="w-3.5 h-3.5" />
                </button>
                <button
                  type="button"
                  onClick={async () => {
                    if (!user) return;
                    try {
                      await removeCategory(user.uid, cat.id);
                      notify('Categoria excluída.');
                    } catch (err) {
                      notify(formatUserFriendlyFirestoreError(err), 'error');
                    }
                  }}
                  aria-label={`Excluir ${cat.name}`}
                  className="p-1.5 text-slate-400 hover:text-rose-600 rounded-md cursor-pointer"
                >
                  <Trash2 className="w-3.5 h-3.5" />
                </button>
              </div>
            </div>
            {cat.subcategories.length > 0 && (
              <p className="mt-4 text-xs text-slate-600 dark:text-slate-400 leading-relaxed">
                {cat.subcategories.join(' · ')}
              </p>
            )}
          </div>
        ))}
      </div>

      <Modal
        open={modalOpen}
        onClose={() => setModalOpen(false)}
        title={editing ? 'Editar categoria' : 'Nova categoria'}
      >
        <form onSubmit={handleSubmit} className="space-y-4">
          <div className="grid sm:grid-cols-2 gap-4">
            <div>
              <label htmlFor="cat-name" className={labelCls}>
                Nome
              </label>
              <input
                id="cat-name"
                type="text"
                maxLength={48}
                value={name}
                onChange={(e) => setName(e.target.value)}
                placeholder="Ex.: Pets, Assinaturas"
                className={inputCls}
                required
              />
            </div>
            <div>
              <label htmlFor="cat-kind" className={labelCls}>
                Tipo
              </label>
              <select
                id="cat-kind"
                value={kind}
                onChange={(e) => setKind(e.target.value as CategoryKind)}
                className={inputCls}
              >
                <option value="expense">Despesa</option>
                <option value="income">Receita</option>
              </select>
            </div>
          </div>
          <div>
            <label htmlFor="cat-subs" className={labelCls}>
              Subcategorias (separadas por vírgula)
            </label>
            <input
              id="cat-subs"
              type="text"
              value={subsInput}
              onChange={(e) => setSubsInput(e.target.value)}
              placeholder="Supermercado, Padaria, Delivery"
              className={inputCls}
            />
          </div>
          <div>
            <span className={labelCls}>Ícone</span>
            <div className="flex flex-wrap gap-1.5">
              {AVAILABLE_ICON_NAMES.map((ic) => (
                <button
                  key={ic}
                  type="button"
                  onClick={() => setIcon(ic)}
                  className={`p-2 rounded-lg border cursor-pointer ${
                    icon === ic
                      ? 'border-emerald-700 bg-emerald-50 text-emerald-700 dark:bg-emerald-950/60 dark:text-emerald-400'
                      : 'border-slate-200 dark:border-slate-700 text-slate-500'
                  }`}
                >
                  <IconGlyph name={ic} />
                </button>
              ))}
            </div>
          </div>
          <div>
            <span className={labelCls}>Cor</span>
            <div className="flex flex-wrap gap-2">
              {COLOR_PALETTE.map((c) => (
                <button
                  key={c}
                  type="button"
                  onClick={() => setColor(c)}
                  className={`w-7 h-7 rounded-md cursor-pointer ${
                    color === c ? 'ring-2 ring-offset-2 ring-slate-900 dark:ring-slate-100' : ''
                  }`}
                  style={{ backgroundColor: c }}
                />
              ))}
            </div>
          </div>
          {error && <p className="text-sm text-rose-700 dark:text-rose-400">{error}</p>}
          <div className="flex items-center justify-end gap-3 pt-2">
            <button
              type="button"
              onClick={() => setModalOpen(false)}
              className="px-4 py-2 text-sm font-medium text-slate-700 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 rounded-lg cursor-pointer"
            >
              Cancelar
            </button>
            <button
              type="submit"
              disabled={saving}
              className="px-5 py-2 text-sm font-semibold fluxo-gradient-btn rounded-lg cursor-pointer disabled:opacity-60"
            >
              {saving ? 'Salvando...' : 'Salvar categoria'}
            </button>
          </div>
        </form>
      </Modal>
    </div>
  );
}
