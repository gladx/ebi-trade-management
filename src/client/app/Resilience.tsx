import { onlineManager } from '@tanstack/react-query';
import { Component, type ReactNode, useEffect } from 'react';

import { ErrorState } from '../ui/display';
import { dismissToast, toast } from '../ui/toast';

const OFFLINE_TOAST = 'offline';

/** «آفلاین هستید؛ تغییرات پس از اتصال ذخیره می‌شوند» while the browser is offline. */
export function OfflineNotice() {
  useEffect(
    () =>
      onlineManager.subscribe((online) => {
        if (online) dismissToast(OFFLINE_TOAST);
        else
          toast({
            id: OFFLINE_TOAST,
            message: 'آفلاین هستید؛ تغییرات پس از اتصال ذخیره می‌شوند',
            icon: 'wifiOff',
            duration: 0,
          });
      }),
    [],
  );
  return null;
}

/** Last-resort boundary so a rendering bug shows the design's error state instead of a blank page. */
export class ErrorBoundary extends Component<{ children: ReactNode }, { error: Error | null }> {
  override state = { error: null as Error | null };

  static getDerivedStateFromError(error: Error) {
    return { error };
  }

  override componentDidCatch(error: Error) {
    console.error(error);
  }

  override render() {
    if (this.state.error) {
      return (
        <div className="grid min-h-dvh place-items-center p-6">
          <ErrorState
            title="مشکلی پیش آمد"
            onRetry={() => {
              this.setState({ error: null });
              location.reload();
            }}
          >
            صفحه درست نمایش داده نشد. دوباره تلاش کنید؛ اطلاعات ثبت‌شدهٔ شما سالم است.
          </ErrorState>
        </div>
      );
    }
    return this.props.children;
  }
}
