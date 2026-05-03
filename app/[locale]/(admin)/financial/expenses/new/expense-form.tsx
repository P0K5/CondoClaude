'use client';

import { useState, useRef, useCallback, useTransition, useEffect, type ChangeEvent } from 'react';
import { useRouter } from 'next/navigation';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';
import { Card, CardContent } from '@/components/ui/card';
import { PageHeader } from '@/components/common/PageHeader';
import {
  FileText,
  X,
  Upload,
  AlertTriangle,
} from 'lucide-react';
import { createExpenseAction, updateExpenseAction, getActiveBudgetCategoriesAction } from '../actions';
import type { SerializedExpense, BudgetCategoryOption } from '../actions';
import { EXPENSE_CATEGORY_CONFIG } from '../expenses-client';

// ---------------------------------------------------------------------------
// Constants
// ---------------------------------------------------------------------------

const MAX_ATTACHMENTS = 10;
const MAX_FILE_SIZE = 10 * 1024 * 1024;
const ALLOWED_TYPES = ['application/pdf', 'image/jpeg', 'image/png', 'image/webp'];
const ALLOWED_EXTENSIONS = '.pdf,.jpg,.jpeg,.png,.webp';

// ---------------------------------------------------------------------------
// Types
// ---------------------------------------------------------------------------

interface UploadedFile {
  id: string;
  file: File;
  previewUrl: string | null;
  error?: string;
}

interface ExistingAttachment {
  id: string;
  url: string;
  filename: string | null;
  mimeType: string | null;
  markedForRemoval: boolean;
}

interface ExpenseFormProps {
  locale: string;
  expense?: SerializedExpense;
}

// ---------------------------------------------------------------------------
// Helpers
// ---------------------------------------------------------------------------

function todayString(): string {
  const iso = new Date().toISOString();
  return iso.substring(0, 10);
}

function isImageMime(mime: string | null) {
  return mime?.startsWith('image/') ?? false;
}

function isImageFile(file: File) {
  return file.type.startsWith('image/');
}

// ---------------------------------------------------------------------------
// Main component
// ---------------------------------------------------------------------------

export function ExpenseForm({ locale, expense }: ExpenseFormProps) {
  const isEdit = !!expense;
  const router = useRouter();
  const [isPending, startTransition] = useTransition();

  // Form state
  const [category, setCategory] = useState(expense?.category ?? '');
  const [description, setDescription] = useState(expense?.description ?? '');
  const [amount, setAmount] = useState(expense?.amount ?? '');
  const [date, setDate] = useState<string>(
    expense?.date ? expense.date.substring(0, 10) : todayString(),
  );
  const [supplier, setSupplier] = useState(expense?.supplier ?? '');
  const [invoiceNumber, setInvoiceNumber] = useState(expense?.invoiceNumber ?? '');
  const [budgetCategoryId, setBudgetCategoryId] = useState<string>(
    expense?.budgetCategoryId ?? '',
  );
  const [budgetCategories, setBudgetCategories] = useState<BudgetCategoryOption[]>([]);

  // Load budget categories for the selected date's fiscal year
  useEffect(() => {
    const fiscalYear = date ? new Date(date).getFullYear() : new Date().getFullYear();
    getActiveBudgetCategoriesAction(fiscalYear).then((result) => {
      if (result.success) setBudgetCategories(result.data);
    });
  }, [date]);

  // Attachment state
  const [newFiles, setNewFiles] = useState<UploadedFile[]>([]);
  const [existingAttachments, setExistingAttachments] = useState<ExistingAttachment[]>(
    expense?.attachments.map((a) => ({ ...a, markedForRemoval: false })) ?? [],
  );

  // UI state
  const [isDragOver, setIsDragOver] = useState(false);
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [submitError, setSubmitError] = useState<string | null>(null);
  const [duplicateWarning, setDuplicateWarning] = useState<string | null>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);

  // ---------------------------------------------------------------------------
  // File handling
  // ---------------------------------------------------------------------------

  const activeAttachmentCount =
    existingAttachments.filter((a) => !a.markedForRemoval).length + newFiles.length;

  const validateAndAddFiles = useCallback(
    (files: FileList | File[]) => {
      const fileArr = Array.from(files);
      const remaining = MAX_ATTACHMENTS - activeAttachmentCount;
      if (remaining <= 0) {
        setErrors((e) => ({ ...e, attachments: `Maximum ${MAX_ATTACHMENTS} attachments reached.` }));
        return;
      }
      const toAdd = fileArr.slice(0, remaining);
      const newEntries: UploadedFile[] = [];
      for (const file of toAdd) {
        if (file.size > MAX_FILE_SIZE) {
          setErrors((e) => ({ ...e, attachments: `"${file.name}" exceeds 10MB.` }));
          continue;
        }
        if (!ALLOWED_TYPES.includes(file.type)) {
          setErrors((e) => ({ ...e, attachments: `"${file.name}": unsupported file type.` }));
          continue;
        }
        newEntries.push({
          id: crypto.randomUUID(),
          file,
          previewUrl: isImageFile(file) ? URL.createObjectURL(file) : null,
        });
      }
      setErrors((e) => { const n = { ...e }; delete n['attachments']; return n; });
      setNewFiles((f) => [...f, ...newEntries]);
    },
    [activeAttachmentCount],
  );

  const removeNewFile = (id: string) => {
    setNewFiles((f) => {
      const removed = f.find((x) => x.id === id);
      if (removed?.previewUrl) URL.revokeObjectURL(removed.previewUrl);
      return f.filter((x) => x.id !== id);
    });
  };

  const toggleRemoveExisting = (id: string) => {
    setExistingAttachments((a) =>
      a.map((att) => att.id === id ? { ...att, markedForRemoval: !att.markedForRemoval } : att),
    );
  };

  // ---------------------------------------------------------------------------
  // Drag & drop
  // ---------------------------------------------------------------------------

  const handleDragOver = (e: React.DragEvent) => {
    e.preventDefault();
    setIsDragOver(true);
  };

  const handleDragLeave = () => setIsDragOver(false);

  const handleDrop = (e: React.DragEvent) => {
    e.preventDefault();
    setIsDragOver(false);
    if (e.dataTransfer.files.length > 0) {
      validateAndAddFiles(e.dataTransfer.files);
    }
  };

  const handleFilePickerChange = (e: ChangeEvent<HTMLInputElement>) => {
    if (e.target.files && e.target.files.length > 0) {
      validateAndAddFiles(e.target.files);
      e.target.value = '';
    }
  };

  const handleDropZoneKeyDown = (e: React.KeyboardEvent) => {
    if (e.key === 'Enter' || e.key === ' ') {
      e.preventDefault();
      fileInputRef.current?.click();
    }
  };

  // ---------------------------------------------------------------------------
  // Validation
  // ---------------------------------------------------------------------------

  function validate(): boolean {
    const errs: Record<string, string> = {};
    if (!category) errs['category'] = 'Category is required.';
    if (!description || description.trim().length < 3) errs['description'] = 'Description must be at least 3 characters.';
    const amtNum = parseFloat(amount.toString().replace(',', '.'));
    if (!amount || isNaN(amtNum) || amtNum <= 0) errs['amount'] = 'Amount must be a positive number.';
    if (!date) errs['date'] = 'Date is required.';
    else if (new Date(date) > new Date()) errs['date'] = 'Date cannot be in the future.';
    setErrors(errs);
    return Object.keys(errs).length === 0;
  }

  // ---------------------------------------------------------------------------
  // Submit
  // ---------------------------------------------------------------------------

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!validate()) return;
    setSubmitError(null);
    setDuplicateWarning(null);

    const formData = new FormData();
    formData.set('category', category);
    formData.set('description', description.trim());
    formData.set('amount', String(parseFloat(amount.toString().replace(',', '.'))));
    formData.set('date', date);
    if (supplier.trim()) formData.set('supplier', supplier.trim());
    if (invoiceNumber.trim()) formData.set('invoiceNumber', invoiceNumber.trim());
    if (budgetCategoryId) formData.set('budgetCategoryId', budgetCategoryId);
    for (const f of newFiles) {
      formData.append('attachments', f.file);
    }
    const toRemove = existingAttachments.filter((a) => a.markedForRemoval);
    for (const a of toRemove) {
      formData.append('removeAttachmentIds', a.id);
    }

    startTransition(async () => {
      try {
        const result = isEdit
          ? await updateExpenseAction(expense!.id, formData)
          : await createExpenseAction(formData);

        if (!result.success) {
          setSubmitError(result.error);
          return;
        }

        if (result.data.duplicateWarning) {
          const warnDate = new Date(result.data.duplicateWarning.existingDate).toLocaleDateString('pt-PT');
          setDuplicateWarning(`A similar expense was already recorded on ${warnDate}.`);
        }

        router.push(`/${locale}/financial/expenses`);
      } catch (err) {
        setSubmitError(err instanceof Error ? err.message : 'Unknown error.');
      }
    });
  };

  // ---------------------------------------------------------------------------
  // Render
  // ---------------------------------------------------------------------------

  return (
    <div className="flex flex-col h-full">
      <PageHeader
        title={isEdit ? 'Edit Expense' : 'Add Expense'}
        description={isEdit ? 'Update expense details' : 'Record a new condominium expense'}
      />

      <div className="flex-1 p-6">
        <form onSubmit={handleSubmit} className="max-w-2xl space-y-6">
          <Card>
            <CardContent className="pt-6 space-y-5">
              {/* Category */}
              <div className="space-y-1.5">
                <Label htmlFor="category">
                  Category <span className="text-destructive">*</span>
                </Label>
                <Select value={category} onValueChange={setCategory}>
                  <SelectTrigger id="category" aria-label="Expense category">
                    <SelectValue placeholder="Select a category" />
                  </SelectTrigger>
                  <SelectContent>
                    {Object.entries(EXPENSE_CATEGORY_CONFIG).map(([value, cfg]) => (
                      <SelectItem key={value} value={value}>
                        <span className="flex items-center gap-2">
                          <cfg.Icon size={14} className={cfg.colorClass} />
                          {cfg.label}
                        </span>
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
                {errors['category'] && <p className="text-destructive text-sm">{errors['category']}</p>}
              </div>

              {/* Budget Category (only when active budget categories exist) */}
              {budgetCategories.length > 0 && (
                <div className="space-y-1.5">
                  <Label htmlFor="budgetCategory">Budget Category</Label>
                  <Select
                    value={budgetCategoryId || 'none'}
                    onValueChange={(v) => setBudgetCategoryId(v === 'none' ? '' : v)}
                  >
                    <SelectTrigger id="budgetCategory" aria-label="Budget category">
                      <SelectValue placeholder="Auto-assign to Others" />
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value="none">Auto-assign to Others</SelectItem>
                      {budgetCategories.map((cat) => (
                        <SelectItem key={cat.id} value={cat.id}>
                          {cat.group ? `${cat.group} / ${cat.name}` : cat.name}
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                  <p className="text-xs text-muted-foreground">
                    Links this expense to your annual budget for tracking.
                  </p>
                </div>
              )}

              {/* Description */}
              <div className="space-y-1.5">
                <Label htmlFor="description">
                  Description <span className="text-destructive">*</span>
                </Label>
                <textarea
                  id="description"
                  value={description}
                  onChange={(e: ChangeEvent<HTMLTextAreaElement>) => setDescription(e.target.value)}
                  placeholder="E.g. Plumbing repair in common area"
                  rows={2}
                  className="flex min-h-[60px] w-full rounded-md border border-input bg-transparent px-3 py-2 text-sm shadow-sm placeholder:text-muted-foreground focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-ring disabled:cursor-not-allowed disabled:opacity-50"
                />
                {errors['description'] && <p className="text-destructive text-sm">{errors['description']}</p>}
              </div>

              {/* Amount */}
              <div className="space-y-1.5">
                <Label htmlFor="amount">
                  Amount (€) <span className="text-destructive">*</span>
                </Label>
                <Input
                  id="amount"
                  type="number"
                  min="0.01"
                  step="0.01"
                  value={amount}
                  onChange={(e: ChangeEvent<HTMLInputElement>) => setAmount(e.target.value)}
                  placeholder="0.00"
                  className="tabular-nums"
                />
                {errors['amount'] && <p className="text-destructive text-sm">{errors['amount']}</p>}
              </div>

              {/* Date */}
              <div className="space-y-1.5">
                <Label htmlFor="date">
                  Date <span className="text-destructive">*</span>
                </Label>
                <Input
                  id="date"
                  type="date"
                  value={date}
                  max={todayString()}
                  onChange={(e: ChangeEvent<HTMLInputElement>) => setDate(e.target.value)}
                />
                {errors['date'] && <p className="text-destructive text-sm">{errors['date']}</p>}
              </div>

              {/* Supplier */}
              <div className="space-y-1.5">
                <Label htmlFor="supplier">
                  Supplier <span className="text-muted-foreground text-sm">(optional)</span>
                </Label>
                <Input
                  id="supplier"
                  value={supplier}
                  onChange={(e: ChangeEvent<HTMLInputElement>) => setSupplier(e.target.value)}
                  placeholder="E.g. ABC Plumbing"
                />
              </div>

              {/* Invoice Number */}
              <div className="space-y-1.5">
                <Label htmlFor="invoiceNumber">
                  Invoice Number <span className="text-muted-foreground text-sm">(optional)</span>
                </Label>
                <Input
                  id="invoiceNumber"
                  value={invoiceNumber}
                  onChange={(e: ChangeEvent<HTMLInputElement>) => setInvoiceNumber(e.target.value)}
                  placeholder="E.g. INV-2026-123"
                />
              </div>

              {/* Attachments */}
              <div className="space-y-2">
                <Label>
                  Attachments <span className="text-muted-foreground text-sm">(optional, max 10)</span>
                </Label>

                {/* Existing attachments (edit mode) */}
                {existingAttachments.length > 0 && (
                  <div role="list" className="grid grid-cols-2 sm:grid-cols-3 gap-3 mb-3">
                    {existingAttachments.map((att) => (
                      <div
                        key={att.id}
                        role="listitem"
                        className={`relative border rounded-md p-2 flex flex-col items-center gap-1 text-sm ${
                          att.markedForRemoval ? 'opacity-40 line-through' : ''
                        }`}
                      >
                        {isImageMime(att.mimeType) ? (
                          // eslint-disable-next-line @next/next/no-img-element
                          <img
                            src={att.url}
                            alt={att.filename ?? 'attachment'}
                            className="w-full h-16 object-cover rounded"
                          />
                        ) : (
                          <FileText size={24} className="text-muted-foreground" />
                        )}
                        <span className="truncate w-full text-center text-xs">
                          {att.filename ?? 'attachment'}
                        </span>
                        <button
                          type="button"
                          onClick={() => toggleRemoveExisting(att.id)}
                          aria-label={att.markedForRemoval ? `Restore ${att.filename}` : `Remove ${att.filename}`}
                          className="absolute top-1 right-1 p-0.5 rounded-full bg-background border hover:bg-secondary"
                        >
                          <X size={12} />
                        </button>
                      </div>
                    ))}
                  </div>
                )}

                {/* New files preview */}
                {newFiles.length > 0 && (
                  <div role="list" className="grid grid-cols-2 sm:grid-cols-3 gap-3 mb-3">
                    {newFiles.map((f) => (
                      <div key={f.id} role="listitem" className="relative border rounded-md p-2 flex flex-col items-center gap-1 text-sm">
                        {f.previewUrl ? (
                          // eslint-disable-next-line @next/next/no-img-element
                          <img
                            src={f.previewUrl}
                            alt={f.file.name}
                            className="w-full h-16 object-cover rounded"
                          />
                        ) : (
                          <FileText size={24} className="text-muted-foreground" />
                        )}
                        <span className="truncate w-full text-center text-xs">{f.file.name}</span>
                        {f.error && (
                          <p className="text-destructive text-xs">{f.error}</p>
                        )}
                        <button
                          type="button"
                          onClick={() => removeNewFile(f.id)}
                          aria-label={`Remove ${f.file.name}`}
                          className="absolute top-1 right-1 p-0.5 rounded-full bg-background border hover:bg-secondary"
                        >
                          <X size={12} />
                        </button>
                      </div>
                    ))}
                  </div>
                )}

                {/* Drop zone */}
                {activeAttachmentCount < MAX_ATTACHMENTS && (
                  <div
                    role="button"
                    tabIndex={0}
                    onClick={() => fileInputRef.current?.click()}
                    onKeyDown={handleDropZoneKeyDown}
                    onDragOver={handleDragOver}
                    onDragLeave={handleDragLeave}
                    onDrop={handleDrop}
                    className={`border-2 border-dashed rounded-lg p-6 text-center cursor-pointer transition-colors ${
                      isDragOver
                        ? 'border-primary bg-primary/5'
                        : 'border-border bg-secondary/30 hover:bg-secondary/50'
                    }`}
                    aria-label="Upload attachments"
                  >
                    <Upload size={20} className="mx-auto mb-2 text-muted-foreground" />
                    <p className="text-sm text-muted-foreground">
                      Drop files here or click to upload
                    </p>
                    <p className="text-xs text-muted-foreground mt-1">
                      PDF, JPG, PNG, WEBP — max 10MB each
                    </p>
                  </div>
                )}

                <input
                  ref={fileInputRef}
                  type="file"
                  accept={ALLOWED_EXTENSIONS}
                  multiple
                  className="hidden"
                  onChange={handleFilePickerChange}
                />

                {errors['attachments'] && (
                  <p className="text-destructive text-sm">{errors['attachments']}</p>
                )}
              </div>
            </CardContent>
          </Card>

          {/* Duplicate warning */}
          {duplicateWarning && (
            <div className="flex items-start gap-2 rounded-md border border-amber-200 bg-amber-50 p-3 text-sm text-amber-800">
              <AlertTriangle size={16} className="shrink-0 mt-0.5" />
              <span>{duplicateWarning}</span>
            </div>
          )}

          {/* Submit error */}
          {submitError && (
            <div className="rounded-md border border-destructive/50 bg-destructive/10 p-3 text-sm text-destructive">
              {submitError}
            </div>
          )}

          {/* Actions */}
          <div className="flex gap-3 justify-end">
            <Button
              type="button"
              variant="outline"
              onClick={() => router.back()}
              disabled={isPending}
            >
              Cancel
            </Button>
            <Button type="submit" disabled={isPending}>
              {isPending ? 'Saving...' : isEdit ? 'Save Changes' : 'Save Expense'}
            </Button>
          </div>
        </form>
      </div>
    </div>
  );
}
