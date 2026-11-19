import { useEffect, useRef, useState } from 'react';

import { type PhotoEntity, photoUrl } from '../../shared/api-types';
import { shrinkImage } from '../lib/compress';
import { useSetPhoto } from '../lib/queries';
import { Button } from '../ui/Button';
import { Avatar } from '../ui/display';
import { toastError } from '../ui/toast';

/** A picture chosen in a form: a new file, removal, or nothing changed. */
export type PhotoChange = File | 'remove' | null;

/**
 * A profile picture in a form: the current one (or initials), «انتخاب عکس» and «حذف عکس». The choice is
 * applied after the form is saved (`useApplyPhoto`), so a new customer gets theirs once they exist.
 */
export function PhotoPicker({
  name,
  id,
  current,
  change,
  onChange,
  disabled,
}: {
  name: string;
  id?: number;
  /** The picture's URL now, if there is one. */
  current: string | undefined;
  change: PhotoChange;
  onChange: (change: PhotoChange) => void;
  disabled?: boolean;
}) {
  const input = useRef<HTMLInputElement>(null);
  const [preview, setPreview] = useState<string | undefined>();
  useEffect(() => {
    if (!(change instanceof File)) return setPreview(undefined);
    const url = URL.createObjectURL(change);
    setPreview(url);
    return () => URL.revokeObjectURL(url);
  }, [change]);
  const shown = change === 'remove' ? undefined : (preview ?? current);

  return (
    <div className="flex items-center gap-3.5">
      <Avatar name={name || '؟'} id={id} src={shown} size="lg" />
      <input
        ref={input}
        type="file"
        accept="image/jpeg,image/png,image/webp"
        className="hidden"
        onChange={async (e) => {
          const file = e.target.files?.[0];
          e.target.value = '';
          if (!file) return;
          if (!file.type.startsWith('image/')) return toastError('فقط عکس (JPEG، PNG، WebP) پذیرفته می‌شود.');
          onChange(await shrinkImage(file));
        }}
      />
      {!disabled && (
        <div className="flex flex-wrap gap-2">
          <Button variant="outline" size="sm" icon="image" onClick={() => input.current?.click()}>
            {shown ? 'تغییر عکس' : 'انتخاب عکس'}
          </Button>
          {shown && (
            <Button
              variant="dangerGhost"
              size="sm"
              icon="trash"
              onClick={() => onChange(current ? 'remove' : null)}
            >
              حذف عکس
            </Button>
          )}
        </div>
      )}
    </div>
  );
}

/** Applies a form's picture change to the saved person; a failure is reported, the form's save stands. */
export function useApplyPhoto(entity: PhotoEntity) {
  const set = useSetPhoto(entity);
  return {
    pending: set.isPending,
    apply: async (id: number, change: PhotoChange) => {
      if (!change) return;
      try {
        await set.mutateAsync({ id, file: change === 'remove' ? null : change });
      } catch {
        toastError('ذخیره شد، اما عکس ذخیره نشد. دوباره تلاش کنید.');
      }
    },
  };
}

export { photoUrl };
