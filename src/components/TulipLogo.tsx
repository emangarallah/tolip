import React from 'react';
import { motion } from 'motion/react';

interface TulipLogoProps {
  className?: string;
  customLogoUrl?: string;
  showText?: boolean;
  letterMark?: boolean;
  size?: 'sm' | 'md' | 'lg';
}

export const TulipLogo: React.FC<TulipLogoProps> = ({
  className = '',
  customLogoUrl,
  showText = true,
  letterMark = false,
  size = 'md',
}) => {
  if (letterMark) {
    const markSize = size === 'sm' ? 'w-8 h-8' : size === 'lg' ? 'w-12 h-12' : 'w-10 h-10';
    const titleSize = size === 'sm' ? 'text-base' : size === 'lg' ? 'text-2xl' : 'text-xl';
    const subSize = size === 'sm' ? 'text-[9px]' : size === 'lg' ? 'text-[11px]' : 'text-[10px]';

    return (
      <motion.div
        className={`flex items-center gap-2.5 ${className}`}
        initial={{ opacity: 0, y: 6 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ duration: 0.45, ease: 'easeOut' }}
      >
        <motion.div
          animate={{
            y: [0, -4.5, 0, -1.4, 0],
            scale: [1, 1.045, 1, 1.02, 1],
            rotateZ: [0, -2.4, 0, 2.4, 0],
            rotateX: [0, 5, 0, -5, 0],
            boxShadow: [
              '0 3px 12px rgba(199,65,105,0.16)',
              '0 10px 30px rgba(199,65,105,0.34)',
              '0 3px 12px rgba(199,65,105,0.16)',
            ],
          }}
          whileHover={{ scale: 1.14, rotateZ: -7, rotateX: 9, y: -5 }}
          transition={{
            y: { duration: 7.2, repeat: Infinity, ease: 'easeInOut' },
            scale: { duration: 8.2, repeat: Infinity, ease: 'easeInOut' },
            rotateZ: { duration: 10, repeat: Infinity, ease: 'easeInOut' },
            rotateX: { duration: 9, repeat: Infinity, ease: 'easeInOut' },
            boxShadow: { duration: 7.5, repeat: Infinity, ease: 'easeInOut' },
          }}
          style={{ transformStyle: 'preserve-3d' }}
          className={`relative flex ${markSize} shrink-0 items-center justify-center overflow-hidden rounded-xl border border-[#F5D5E2] bg-gradient-to-br from-[#FFF8FA] via-[#FCE8EF] to-[#F0F6F1]`}
          aria-hidden="true"
        >
          <motion.span
            aria-hidden="true"
            className="pointer-events-none absolute -inset-1 rounded-2xl bg-[#E98EAD]/35 blur-md"
            animate={{ opacity: [0.08, 0.42, 0.08], scale: [0.82, 1.24, 0.82] }}
            transition={{ duration: 8, repeat: Infinity, ease: 'easeInOut', delay: 0.6 }}
          />
          <motion.span
            aria-hidden="true"
            className="pointer-events-none absolute inset-[2px] rounded-[10px] border border-[#E98EAD]/35"
            animate={{ opacity: [0.55, 0.12, 0.55], scale: [1, 1.12, 1] }}
            transition={{ duration: 6.4, repeat: Infinity, ease: 'easeInOut', delay: 1.1 }}
          />
          <motion.span
            aria-hidden="true"
            className="pointer-events-none absolute inset-0 bg-gradient-to-tr from-transparent via-white/65 to-transparent"
            animate={{ opacity: [0.2, 0.75, 0.2], x: ['-18%', '18%', '-18%'] }}
            transition={{ duration: 7.2, repeat: Infinity, ease: 'easeInOut', delay: 0.8 }}
          />
          <motion.span
            aria-hidden="true"
            className="pointer-events-none absolute inset-y-0 -left-1/2 z-20 w-1/2 skew-x-[-24deg] bg-gradient-to-r from-transparent via-white/90 to-transparent"
            initial={{ x: '-100%', opacity: 0 }}
            animate={{ x: ['-100%', '300%'], opacity: [0, 0.85, 0] }}
            transition={{ duration: 1.45, repeat: Infinity, repeatDelay: 5.5, ease: 'easeInOut', delay: 1.2 }}
          />
          <motion.span
            initial={{ opacity: 0, scale: 0.5, rotate: -32, y: 8 }}
            animate={{
              opacity: 1,
              scale: [1, 1.1, 1],
              rotate: [-12, -6, -12],
              y: [0, -1.5, 0],
              filter: [
                'drop-shadow(0 2px 3px rgba(143,35,72,0.12))',
                'drop-shadow(0 5px 8px rgba(199,65,105,0.42))',
                'drop-shadow(0 2px 3px rgba(143,35,72,0.12))',
              ],
            }}
            transition={{
              opacity: { duration: 0.45, delay: 0.08 },
              scale: { duration: 7.4, repeat: Infinity, ease: 'easeInOut', delay: 0.8 },
              rotate: { duration: 8.8, repeat: Infinity, ease: 'easeInOut', delay: 0.8 },
              y: { duration: 6.2, repeat: Infinity, ease: 'easeInOut', delay: 0.8 },
              filter: { duration: 7.4, repeat: Infinity, ease: 'easeInOut', delay: 0.8 },
            }}
            style={{ transformOrigin: '50% 55%', transformStyle: 'preserve-3d' }}
            className="relative z-10 font-serif text-[29px] italic font-black leading-none text-transparent bg-clip-text bg-gradient-to-br from-[#F08AA9] via-[#C74169] to-[#8F2348] dark:from-[#FFC1D5] dark:via-[#F58BAA] dark:to-[#D45278] drop-shadow-[0_1px_1px_rgba(255,255,255,0.85)]"
          >
            T
          </motion.span>
          <motion.span
            aria-hidden="true"
            className="pointer-events-none absolute right-[17%] top-[17%] h-1 w-1 rounded-full bg-white shadow-[0_0_6px_rgba(255,255,255,0.95)]"
            animate={{ x: [0, 2, 0], y: [0, -4, 0], opacity: [0.2, 1, 0.2], scale: [0.8, 1.5, 0.8] }}
            transition={{ duration: 4.8, repeat: Infinity, ease: 'easeInOut', delay: 0.6 }}
          />
          <motion.span
            aria-hidden="true"
            className="pointer-events-none absolute bottom-[17%] left-[18%] h-1 w-1 rounded-full bg-[#E98EAD] shadow-[0_0_6px_rgba(233,142,173,0.85)]"
            animate={{ x: [0, -2, 0], y: [0, 3, 0], opacity: [0.15, 0.9, 0.15], scale: [0.7, 1.4, 0.7] }}
            transition={{ duration: 5.4, repeat: Infinity, ease: 'easeInOut', delay: 1.3 }}
          />
          <span className="absolute left-[23%] top-[18%] h-1.5 w-1.5 rounded-full bg-white shadow-[0_0_5px_rgba(255,255,255,0.95)]" />
        </motion.div>

        {showText && (
          <motion.div
            initial={{ opacity: 0, x: -8 }}
            animate={{ opacity: 1, x: 0 }}
            transition={{ duration: 0.42, delay: 0.12 }}
            className="flex flex-col text-right leading-none select-none"
          >
            <motion.span
              animate={{
                y: [0, -0.6, 0],
                scale: [1, 1.015, 1],
              }}
              whileHover={{ scale: 1.03 }}
              whileTap={{ scale: 0.99 }}
              transition={{
                y: { duration: 5, repeat: Infinity, ease: 'easeInOut' },
                scale: { duration: 5, repeat: Infinity, ease: 'easeInOut' },
              }}
              className={`${titleSize} relative inline-flex items-center gap-1 font-bold tracking-tight text-[#1F2421] dark:text-[#FFE8EF] dark:drop-shadow-[0_1px_8px_rgba(240,168,193,0.28)]`}
              style={{ fontFamily: "'Tajawal', sans-serif" }}
            >
              <span className="relative z-10 inline-block">
                <span className="relative z-10">توليب</span>
                <motion.span
                  aria-hidden="true"
                  className="pointer-events-none absolute inset-0 z-20 whitespace-nowrap bg-gradient-to-r from-transparent via-[#F6B5C9] dark:via-[#FFF0F5] to-transparent bg-clip-text text-transparent"
                  animate={{
                    backgroundPosition: ['120% 50%', '-120% 50%'],
                    opacity: [0, 0.95, 0],
                  }}
                  transition={{
                    backgroundPosition: { duration: 2.6, repeat: Infinity, repeatDelay: 2.2, ease: 'easeInOut' },
                    opacity: { duration: 2.6, repeat: Infinity, repeatDelay: 2.2, ease: 'easeInOut' },
                  }}
                  style={{
                    backgroundSize: '250% 100%',
                    WebkitBackgroundClip: 'text',
                    WebkitTextFillColor: 'transparent',
                  }}
                >
                  توليب
                </motion.span>
              </span>
              <motion.span
                aria-hidden="true"
                className="text-[0.62em] text-[#D45278] dark:text-[#F0A8C1]"
                animate={{
                  opacity: [0.45, 1, 0.45],
                  scale: [0.82, 1.2, 0.82],
                  rotate: [0, 18, 0],
                }}
                transition={{ duration: 3.8, repeat: Infinity, ease: 'easeInOut' }}
              >
                ✦
              </motion.span>

            </motion.span>
            <span className={`${subSize} tracking-[0.16em] uppercase text-[#C74169] dark:text-[#E06287] font-medium mt-1 font-sans`}>Tulip Natural Care</span>
          </motion.div>
        )}
      </motion.div>
    );
  }

  if (customLogoUrl && customLogoUrl.trim().length > 0) {
    const imgHeight = size === 'sm' ? 'h-8' : size === 'lg' ? 'h-14' : 'h-10';
    return (
      <motion.div
        className={`flex items-center gap-3 ${className}`}
        initial={{ opacity: 0, y: 6 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ duration: 0.45, ease: 'easeOut' }}
      >
        <motion.img
          src={customLogoUrl}
          alt="شعار توليب للعناية الطبيعية"
          className={`${imgHeight} w-auto object-contain`}
          initial={{ opacity: 0, scale: 0.9 }}
          animate={{ opacity: 1, scale: [1, 1.025, 1], y: [0, -3, 0], rotate: [0, 0.65, 0, -0.65, 0] }}
          whileHover={{ scale: 1.05 }}
          transition={{
            opacity: { duration: 0.5, ease: 'easeOut' },
            scale: { duration: 6.6, repeat: 0, ease: 'easeInOut', delay: 0.8 },
            y: { duration: 5.8, repeat: 0, ease: 'easeInOut', delay: 0.8 },
            rotate: { duration: 8, repeat: 0, ease: 'easeInOut', delay: 0.8 },
          }}
          onError={(event) => {
            (event.target as HTMLElement).style.display = 'none';
          }}
        />
        {showText && (
          <div className="flex flex-col text-right">
            <span className="text-lg font-bold tracking-tight text-[#1F2421] dark:text-white">توليب</span>
            <span className="text-[10px] uppercase tracking-widest text-[#D45278] font-medium -mt-1">Tulip Natural Care</span>
          </div>
        )}
      </motion.div>
    );
  }

  const iconSize = size === 'sm' ? 'w-8 h-8' : size === 'lg' ? 'w-12 h-12' : 'w-10 h-10';
  const titleSize = size === 'sm' ? 'text-base' : size === 'lg' ? 'text-2xl' : 'text-xl';
  const subSize = size === 'sm' ? 'text-[9px]' : size === 'lg' ? 'text-[11px]' : 'text-[10px]';

  return (
    <motion.div
      className={`flex items-center gap-2.5 ${className}`}
      initial={{ opacity: 0, y: 6 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: 0.45, ease: 'easeOut' }}
    >
      <motion.div
        animate={{ y: [0, -2.8, 0], scale: [1, 1.02, 1], rotateZ: [0, 1.2, 0, -1.2, 0] }}
        whileHover={{ scale: 1.07, rotate: -4 }}
        transition={{
          y: { duration: 5.6, repeat: 0, ease: 'easeInOut' },
          scale: { duration: 6.8, repeat: 0, ease: 'easeInOut' },
          rotateZ: { duration: 8, repeat: 0, ease: 'easeInOut' },
        }}
        className={`relative ${iconSize} shrink-0 flex items-center justify-center rounded-xl bg-gradient-to-br from-[#FFF0F4] to-[#F2F8F4] p-1.5 shadow-sm border border-[#F5E1E8]`}
      >
        <motion.svg viewBox="0 0 100 100" className="w-full h-full" fill="none" xmlns="http://www.w3.org/2000/svg">
          <motion.path
            d="M50 92V52"
            initial={{ pathLength: 0, opacity: 0 }}
            animate={{ pathLength: 1, opacity: 1 }}
            transition={{ duration: 0.65, ease: 'easeOut' }}
            stroke="#3B6948" strokeWidth="4" strokeLinecap="round"
          />
          <motion.path
            d="M50 78C38 74 24 64 26 48C36 48 46 62 50 70"
            initial={{ opacity: 0, scale: 0.75 }}
            animate={{ opacity: 0.9, scale: 1 }}
            transition={{ duration: 0.42, delay: 0.32, ease: 'easeOut' }}
            style={{ transformOrigin: '50px 70px' }}
            fill="#4A7C59"
          />
          <motion.path
            d="M50 70C54 62 64 48 74 48C76 64 62 74 50 78"
            initial={{ opacity: 0, scale: 0.75 }}
            animate={{ opacity: 0.95, scale: 1 }}
            transition={{ duration: 0.42, delay: 0.42, ease: 'easeOut' }}
            style={{ transformOrigin: '50px 70px' }}
            fill="#3B6948"
          />
          <motion.ellipse
            cx="50" cy="36" rx="12" ry="22" fill="#C74169"
            initial={{ opacity: 0, scaleY: 0.35 }}
            animate={{ opacity: 1, scaleY: 1 }}
            transition={{ type: 'spring', stiffness: 180, damping: 15, delay: 0.5 }}
            style={{ transformOrigin: '50px 36px' }}
          />
          <motion.path
            d="M50 56C34 54 22 40 26 22C38 22 48 38 50 56Z"
            initial={{ opacity: 0, scale: 0.82, rotate: -8 }}
            animate={{ opacity: 1, scale: 1, rotate: 0 }}
            transition={{ duration: 0.48, delay: 0.58, ease: 'easeOut' }}
            style={{ transformOrigin: '50px 48px' }}
            fill="#E06287"
          />
          <motion.path
            d="M50 56C66 54 78 40 74 22C62 22 52 38 50 56Z"
            initial={{ opacity: 0, scale: 0.82, rotate: 8 }}
            animate={{ opacity: 1, scale: 1, rotate: 0 }}
            transition={{ duration: 0.48, delay: 0.68, ease: 'easeOut' }}
            style={{ transformOrigin: '50px 48px' }}
            fill="#D45278"
          />
          <motion.path
            d="M48 24C44 32 44 42 48 48"
            initial={{ pathLength: 0, opacity: 0 }}
            animate={{ pathLength: 1, opacity: 0.75 }}
            transition={{ duration: 0.45, delay: 0.9, ease: 'easeOut' }}
            stroke="#FFF0F5" strokeWidth="2" strokeLinecap="round"
          />
        </motion.svg>
      </motion.div>

      {showText && (
        <motion.div
          initial={{ opacity: 0, x: -8 }}
          animate={{ opacity: 1, x: 0 }}
          transition={{ duration: 0.42, delay: 0.12 }}
          className="flex flex-col text-right leading-none select-none"
        >
          <span className={`${titleSize} font-bold tracking-tight text-[#1F2421] dark:text-white`}>توليب</span>
          <span className={`${subSize} tracking-[0.16em] uppercase text-[#C74169] dark:text-[#E06287] font-medium mt-1 font-sans`}>Tulip Natural Care</span>
        </motion.div>
      )}
    </motion.div>
  );
};
