import { errorMessage, useCatalogFormat, useSession } from '@barff/core';
import { Button, Input, Select, toast } from '@barff/ui';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Plus } from 'lucide-react';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { CATALOG_KEY, categoriesQuery, createCategory } from './api';

/**
 * B35: kategoriya tanlash + shu yerning o'zida yangisini qo'shish. Ro'yxat bo'sh bo'lsa ham
 * mahsulot saqlanadi — server "Umumiy" kategoriyani o'zi yaratadi.
 */
export function CategoryField({
  value,
  onChange,
  error,
}: {
  value: string;
  onChange: (slug: string) => void;
  error?: string | undefined;
}) {
  const { t } = useTranslation();
  const f = useCatalogFormat();
  const session = useSession();
  const qc = useQueryClient();
  const categories = useQuery(categoriesQuery(session));
  const [adding, setAdding] = useState(false);
  const [name, setName] = useState('');

  const add = useMutation({
    mutationFn: () => createCategory(session, name.trim()),
    onSuccess: (cat) => {
      void qc.invalidateQueries({ queryKey: CATALOG_KEY });
      onChange(cat.slug);
      setAdding(false);
      setName('');
      toast.success(t('adminProducts.categoryAdded'));
    },
    onError: (e) => {
      toast.error(errorMessage(t, e));
    },
  });

  const list = categories.data ?? [];
  const empty = categories.isSuccess && list.length === 0;

  return (
    <div className="flex flex-col gap-2">
      <Select
        label={t('adminProducts.category')}
        placeholder={empty ? t('adminProducts.categoryDefault') : t('adminProducts.auto')}
        value={value || undefined}
        onValueChange={onChange}
        error={error}
        disabled={empty}
        options={list.map((c) => ({
          value: c.slug,
          label: f.lang === 'ru' ? c.name.ru : c.name.uz,
        }))}
      />
      {adding ? (
        // Mahsulot formasi ichida — ichma-ich <form> emas: Enter tugmasi shu yerda ushlanadi.
        <div className="flex items-end gap-2">
          <Input
            containerClassName="flex-1"
            label={t('adminProducts.newCategoryName')}
            value={name}
            autoFocus
            maxLength={80}
            onChange={(e) => {
              setName(e.target.value);
            }}
            onKeyDown={(e) => {
              if (e.key !== 'Enter') return;
              e.preventDefault();
              if (name.trim().length >= 2) add.mutate();
            }}
          />
          <Button
            type="button"
            loading={add.isPending}
            disabled={name.trim().length < 2}
            onClick={() => {
              add.mutate();
            }}
          >
            {t('adminProducts.addCategory')}
          </Button>
        </div>
      ) : (
        <Button
          type="button"
          variant="ghost"
          className="self-start text-link"
          onClick={() => {
            setAdding(true);
          }}
        >
          <Plus aria-hidden />
          {t('adminProducts.newCategory')}
        </Button>
      )}
    </div>
  );
}
