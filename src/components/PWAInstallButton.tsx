import React, { useEffect, useState } from 'react';
import { Download, Smartphone } from 'lucide-react';

interface PWAInstallButtonProps {
  className?: string;
}

export const PWAInstallButton: React.FC<PWAInstallButtonProps> = ({ className = '' }) => {
  const [isInstalled, setIsInstalled] = useState(false);
  const [isIOS, setIsIOS] = useState(false);

  useEffect(() => {
    const standalone = window.matchMedia('(display-mode: standalone)').matches ||
      (window.navigator as Navigator & { standalone?: boolean }).standalone === true;
    setIsInstalled(standalone);
    setIsIOS(/iphone|ipad|ipod/i.test(window.navigator.userAgent) && !standalone);

    const onInstalled = () => setIsInstalled(true);
    window.addEventListener('appinstalled', onInstalled);
    return () => window.removeEventListener('appinstalled', onInstalled);
  }, []);

  if (isInstalled) return null;

  const handleInstall = () => {
    // Do not cancel beforeinstallprompt: let supported browsers show their
    // native install UI instead of suppressing it and leaving a deferred event.
    const message = isIOS
      ? 'لتثبيت توليب على iPhone أو iPad: افتحي الموقع في Safari، اضغطي زر المشاركة، ثم اختاري «إضافة إلى الشاشة الرئيسية».'
      : 'لتثبيت توليب: افتحي قائمة المتصفح (⋮ أو ⋯) ثم اختاري «تثبيت التطبيق» أو «إضافة إلى الشاشة الرئيسية».';
    window.alert(message);
  };

  return (
    <button type="button" onClick={handleInstall} className={className} aria-label="تثبيت متجر توليب على الجهاز">
      {isIOS ? <Smartphone className="h-4 w-4 shrink-0" /> : <Download className="h-4 w-4 shrink-0" />}
      <span>تثبيت التطبيق</span>
    </button>
  );
};
