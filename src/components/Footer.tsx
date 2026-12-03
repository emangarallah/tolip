import React from 'react';
import { motion } from 'motion/react';
import { MessageCircle, Facebook, Instagram, Lock, Heart, ArrowUpRight, Sun, Moon, Truck } from 'lucide-react';
import { TulipLogo } from './TulipLogo.tsx';
import { PWAInstallButton } from './PWAInstallButton.tsx';
import type { Category, StoreSettings } from '../types/store.ts';
import type { PolicyType } from './PolicyModal.tsx';
import { Language, Theme, translations } from '../utils/i18n.ts';

interface FooterProps {
  settings: StoreSettings;
  categories: Category[];
  language: Language;
  theme: Theme;
  activeTab?: string;
  onNavigate: (tab: string, categoryId?: string) => void;
  onOpenPolicy: (type: PolicyType) => void;
  onOpenAdmin: () => void;
  onToggleTheme: () => void;
}

export const Footer: React.FC<FooterProps> = ({
  settings,
  categories,
  language,
  theme,
  activeTab = 'home',
  onNavigate,
  onOpenPolicy,
  onOpenAdmin,
  onToggleTheme,
}) => {
  const t = translations[language];

  return (
    <footer className="tolip-store-footer bg-[#FAF8F5] dark:bg-[#121513] border-t border-[#EFE9E2] dark:border-[#222724] text-[#4A4E4B] dark:text-[#A8B0AA] text-start pt-10 pb-8 sm:pt-16 sm:pb-12 transition-colors duration-200">
      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
        <div className="tolip-footer-grid grid grid-cols-2 gap-x-5 gap-y-7 sm:gap-y-8 md:grid-cols-2 lg:grid-cols-5 lg:gap-8 pb-8 sm:pb-12 border-b border-[#EAE3DC] dark:border-[#262C28]">
          {/* Column 1 & 2: Brand Story & Official Contacts */}
          <div className="col-span-2 min-w-0 space-y-5 md:col-span-2 lg:col-span-2">
            <TulipLogo customLogoUrl={settings.logoUrl} size="lg" letterMark />
            <p className="text-xs sm:text-sm text-[#616662] dark:text-[#A8B0AA] leading-relaxed max-w-sm">
              {language === 'ar' ? (settings.storeDescription || t.defaultHeroSubtext) : t.defaultHeroSubtext}
            </p>

            <div className="space-y-2.5 pt-1 text-xs">
              <a
                href={settings.whatsappOfficialLink || `https://wa.me/967${settings.whatsappPhone}`}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex items-center gap-2.5 text-[#1F2421] dark:text-white hover:text-[#25D366] dark:hover:text-[#42E67D] transition-colors"
              >
                <div className="w-8 h-8 rounded-full bg-[#EBF8EE] dark:bg-[#1A3121] flex items-center justify-center text-[#25D366]">
                  <MessageCircle className="w-4 h-4" />
                </div>
                <div>
                  <span className="block font-bold">{t.officialStoreWhatsApp}</span>
                  <span className="tabular-nums font-mono text-[#717772] dark:text-[#8D9690]" dir="ltr">
                    +967 {settings.whatsappPhone}
                  </span>
                </div>
              </a>

              <motion.div
                initial={{ opacity: 0, y: 12 }}
                whileInView={{ opacity: 1, y: 0 }}
                viewport={{ once: true, amount: 0.35 }}
                transition={{ duration: 0.55, ease: 'easeOut' }}
                className="relative isolate overflow-hidden rounded-2xl border border-[#F0D4DF] bg-gradient-to-br from-[#FFF9FB] via-[#FFF0F5] to-[#F4F8F2] p-4 shadow-[0_10px_28px_rgba(199,65,105,0.09)] dark:border-[#50303B] dark:from-[#2A1B21] dark:via-[#24191E] dark:to-[#1A261E]"
              >
                <motion.span
                  aria-hidden="true"
                  className="pointer-events-none absolute inset-y-0 -left-1/3 z-0 w-1/3 skew-x-[-24deg] bg-gradient-to-r from-transparent via-white/70 to-transparent dark:via-white/10"
                  animate={{ x: ['-30%', '430%'], opacity: [0, 0.7, 0] }}
                  transition={{ duration: 1.8, repeat: Infinity, repeatDelay: 7, ease: 'easeInOut' }}
                />
                <div className="relative z-10 flex items-center gap-3">
                  <motion.div
                    animate={{ y: [0, -2, 0], scale: [1, 1.06, 1] }}
                    transition={{ duration: 3.8, repeat: Infinity, ease: 'easeInOut' }}
                    className="flex h-11 w-11 shrink-0 items-center justify-center rounded-2xl bg-[#C74169] text-white shadow-lg shadow-[#C74169]/20 dark:bg-[#D45278]"
                  >
                    <Truck className="h-5 w-5" />
                  </motion.div>
                  <div className="min-w-0">
                    <p className="text-sm font-black text-[#8F2348] dark:text-[#F0A8C1]">
                      {language === 'ar' ? 'التوصيل متاح إليك' : 'Delivery available for you'}
                    </p>
                    <p className="mt-1 text-[11px] leading-5 text-[#765965] dark:text-[#D1AAB8]">
                      {language === 'ar' ? 'تغطية توصيل داخل اليمن وإلى السعودية' : 'Delivery across Yemen and to Saudi Arabia'}
                    </p>
                  </div>
                </div>

                <div className="relative z-10 mt-4 grid grid-cols-1 gap-2 sm:grid-cols-2">
                  <div className="flex min-h-11 items-center gap-2 rounded-xl border border-[#F0D4DF] bg-white/80 px-3 py-2 text-[11px] font-bold text-[#713047] shadow-sm dark:border-[#50303B] dark:bg-[#321F28]/80 dark:text-[#F4C6D5]">
                    <span className="text-lg" aria-hidden="true">🇾🇪</span>
                    <span>{language === 'ar' ? 'جميع محافظات الجمهورية اليمنية' : 'All governorates of Yemen'}</span>
                  </div>
                  <div className="flex min-h-11 items-center gap-2 rounded-xl border border-[#E2E9DF] bg-white/80 px-3 py-2 text-[11px] font-bold text-[#365B3E] shadow-sm dark:border-[#344B38] dark:bg-[#1C2B20]/80 dark:text-[#B9D9BF]">
                    <span className="text-lg" aria-hidden="true">🇸🇦</span>
                    <span>{language === 'ar' ? 'المملكة العربية السعودية' : 'Saudi Arabia'}</span>
                  </div>
                </div>
              </motion.div>
            </div>

            {/* Social Links & Theme/Language shortcuts in footer */}
            <div className="flex items-center gap-3 pt-2">
              <a
                href={settings.facebookUrl || 'https://www.facebook.com/profile.php?id=61593499303278'}
                target="_blank"
                rel="noopener noreferrer"
                aria-label="Facebook"
                className="w-9 h-9 rounded-full bg-white dark:bg-[#1E2320] border border-[#D9D2C9] dark:border-[#2D332F] hover:border-[#1877F2] hover:text-[#1877F2] text-[#4A4E4B] dark:text-white flex items-center justify-center transition-colors shadow-sm"
              >
                <Facebook className="w-4 h-4" />
              </a>
              <a
                href={settings.instagramUrl || 'https://www.instagram.com/tolip.s14/'}
                target="_blank"
                rel="noopener noreferrer"
                aria-label="Instagram"
                className="w-9 h-9 rounded-full bg-white dark:bg-[#1E2320] border border-[#D9D2C9] dark:border-[#2D332F] hover:border-[#E1306C] hover:text-[#E1306C] text-[#4A4E4B] dark:text-white flex items-center justify-center transition-colors shadow-sm"
              >
                <Instagram className="w-4 h-4" />
              </a>
              <a
                href={settings.whatsappOfficialLink || `https://wa.me/967${settings.whatsappPhone}`}
                target="_blank"
                rel="noopener noreferrer"
                aria-label="WhatsApp"
                className="w-9 h-9 rounded-full bg-[#25D366] text-white hover:bg-[#20BA57] flex items-center justify-center transition-colors shadow-sm"
              >
                <MessageCircle className="w-4 h-4" />
              </a>

              {activeTab === 'home' && (
                <>
                  <span className="h-5 w-px bg-[#D9D2C9] dark:bg-[#2D332F] mx-1" />

                  {/* Theme Toggle shortcut in footer */}
                  <button
                    onClick={onToggleTheme}
                    className="p-2 rounded-full bg-white dark:bg-[#1E2320] border border-[#D9D2C9] dark:border-[#2D332F] text-[#4A4E4B] dark:text-[#D1D8D3] hover:text-[#1F2421] dark:hover:text-white transition-colors"
                    title={theme === 'dark' ? t.themeLight : t.themeDark}
                  >
                    {theme === 'dark' ? <Sun className="w-4 h-4 text-amber-400" /> : <Moon className="w-4 h-4 text-[#555C57]" />}
                  </button>                </>
              )}
            </div>
          </div>

          {/* Column 3: Categories Links */}
          <div className="min-w-0 space-y-2.5 sm:space-y-4">
            <h4 className="min-h-0 text-[11px] sm:text-xs font-extrabold uppercase tracking-normal sm:tracking-wider leading-5 whitespace-normal text-[#1F2421] dark:text-white">
              {t.storeCategories}
            </h4>
            <ul className="space-y-2 text-xs sm:space-y-2.5 sm:text-xs">
              {categories.map((cat) => (
                <li key={cat.id}>
                  <button
                    onClick={() => onNavigate('products', cat.id)}
                    className="block w-full min-h-8 py-1 text-start text-xs leading-5 whitespace-normal break-words text-[#616662] dark:text-[#A8B0AA] hover:text-[#C74169] dark:hover:text-[#E06287] transition-colors"
                  >
                    {cat.name}
                  </button>
                </li>
              ))}
            </ul>
          </div>

          {/* Column 4: Quick Navigation Links */}
          <div className="min-w-0 space-y-2.5 sm:space-y-4">
            <h4 className="min-h-0 text-[11px] sm:text-xs font-extrabold uppercase tracking-normal sm:tracking-wider leading-5 whitespace-normal text-[#1F2421] dark:text-white">
              {t.quickLinks}
            </h4>
            <ul className="space-y-2 text-xs sm:space-y-2.5 sm:text-xs">
              <li>
                <button
                  onClick={() => onNavigate('home')}
                  className="block w-full min-h-8 py-1 text-start text-xs leading-5 whitespace-normal break-words text-[#616662] dark:text-[#A8B0AA] hover:text-[#C74169] dark:hover:text-[#E06287] transition-colors"
                >
                  {t.home}
                </button>
              </li>
              <li>
                <button
                  onClick={() => onNavigate('products')}
                  className="block w-full min-h-8 py-1 text-start text-xs leading-5 whitespace-normal break-words text-[#616662] dark:text-[#A8B0AA] hover:text-[#C74169] dark:hover:text-[#E06287] transition-colors"
                >
                  {t.allProducts}
                </button>
              </li>
              <li>
                <button
                  onClick={() => onNavigate('categories')}
                  className="block w-full min-h-8 py-1 text-start text-xs leading-5 whitespace-normal break-words text-[#616662] dark:text-[#A8B0AA] hover:text-[#C74169] dark:hover:text-[#E06287] transition-colors"
                >
                  {t.categories}
                </button>
              </li>
              <li>
                <button
                  onClick={() => onNavigate('offers')}
                  className="block w-full min-h-8 py-1 text-start text-xs leading-5 whitespace-normal break-words text-[#616662] dark:text-[#A8B0AA] hover:text-[#C74169] dark:hover:text-[#E06287] transition-colors"
                >
                  {language === 'ar' ? 'العروض' : 'Offers'}
                </button>
              </li>
              <li>
                <button
                  onClick={() => onOpenPolicy('about')}
                  className="block w-full min-h-8 py-1 text-start text-xs leading-5 whitespace-normal break-words text-[#616662] dark:text-[#A8B0AA] hover:text-[#C74169] dark:hover:text-[#E06287] transition-colors"
                >
                  {t.about}
                </button>
              </li>
              <li>
                <a
                  href={settings.whatsappOfficialLink || `https://wa.me/967${settings.whatsappPhone}`}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="flex min-h-8 w-full flex-wrap items-center gap-1.5 py-1 text-start text-xs leading-5 whitespace-normal break-words text-[#616662] dark:text-[#A8B0AA] hover:text-[#25D366] dark:hover:text-[#42E67D] transition-colors"
                >
                  <span>{t.storeWhatsApp}</span>
                  <ArrowUpRight className="w-3 h-3" />
                </a>
              </li>
            </ul>
          </div>

          {/* Column 5: Store Policies */}
          <div className="tolip-footer-policies col-span-2 min-w-0 space-y-2.5 sm:space-y-4 lg:col-span-1">
            <h4 className="min-h-0 text-[11px] sm:text-xs font-extrabold uppercase tracking-normal sm:tracking-wider leading-5 whitespace-normal text-[#1F2421] dark:text-white">
              {t.storePolicies}
            </h4>
            <ul className="grid grid-cols-1 gap-y-1 text-xs sm:gap-y-2.5 sm:text-xs">
              <li className="order-1 sm:order-1">
                <button
                  onClick={() => onOpenPolicy('privacy')}
                  className="tolip-footer-policy-link flex w-full min-h-9 items-center py-1.5 text-start text-xs leading-6 whitespace-normal text-[#616662] dark:text-[#A8B0AA] hover:text-[#C74169] dark:hover:text-[#E06287] transition-colors"
                >
                  {t.privacyPolicy}
                </button>
              </li>
              <li className="order-3 sm:order-2">
                <button
                  onClick={() => onOpenPolicy('delivery')}
                  className="tolip-footer-policy-link flex w-full min-h-9 items-center py-1.5 text-start text-xs leading-6 whitespace-normal text-[#616662] dark:text-[#A8B0AA] hover:text-[#C74169] dark:hover:text-[#E06287] transition-colors"
                >
                  {t.deliveryPolicy}
                </button>
              </li>
              <li className="order-2 sm:order-3">
                <button
                  onClick={() => onOpenPolicy('return')}
                  className="tolip-footer-policy-link flex w-full min-h-9 items-center py-1.5 text-start text-xs leading-6 whitespace-normal text-[#616662] dark:text-[#A8B0AA] hover:text-[#C74169] dark:hover:text-[#E06287] transition-colors"
                >
                  {t.returnPolicy}
                </button>
              </li>
              <li className="order-4 col-span-2 pt-2">
                <button
                  onClick={onOpenAdmin}
                  className="inline-flex min-h-9 w-full items-center justify-start gap-1.5 text-start text-xs font-medium text-[#717772] dark:text-[#A8B0AA] hover:text-[#1F2421] dark:hover:text-white p-1 rounded transition-colors"
                >
                  <Lock className="w-3.5 h-3.5" />
                  <span>{t.adminDashboard}</span>
                </button>
              </li>
            </ul>
          </div>
        </div>

        {/* App installation at the bottom of the footer */}
        <div className="flex justify-center pt-6 sm:pt-8">
          <PWAInstallButton className="inline-flex min-h-11 items-center justify-center gap-2 rounded-full border border-[#E9D5DE] bg-[#FFF0F5] px-5 text-sm font-bold text-[#A52E58] transition-colors hover:bg-[#FBE0EA] dark:border-[#50303B] dark:bg-[#2B1720] dark:text-[#F0A8C1] dark:hover:bg-[#3A1D29]" />
        </div>

        {/* Footer Bottom Line */}
        <div className="mt-6 flex flex-col items-center gap-2.5 border-t border-[#EAE3DC] pt-5 text-[10px] leading-6 text-[#8C938E] dark:border-[#262C28] dark:text-[#78827A] sm:mt-8 sm:flex-row sm:justify-between sm:gap-4 sm:pt-6 sm:text-xs">
          <p className="w-full max-w-full px-1 text-center leading-6 sm:w-auto sm:px-0 sm:text-start" dir="auto">
            {t.allRightsReserved.replace('{year}', String(new Date().getFullYear()))}
          </p>
          <p className="flex max-w-full items-center justify-center gap-2 text-center leading-6 sm:justify-end sm:text-start">
            <span>{t.footerLoveNote}</span>
            <Heart className="h-3.5 w-3.5 shrink-0 text-[#C74169] dark:text-[#E06287] fill-[#C74169] dark:fill-[#E06287]" />
          </p>
        </div>
      </div>
    </footer>
  );
};
