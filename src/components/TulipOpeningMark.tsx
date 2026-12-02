import React from 'react';
import { motion } from 'motion/react';

export const TulipOpeningMark: React.FC<{ className?: string }> = ({ className = '' }) => (
  <motion.span
    className="tulip-opening-3d"
    aria-hidden="false"
    initial={{ opacity: 0, y: 10, scale: 0.96 }}
    animate={{ opacity: 1, y: 0, scale: 1 }}
    transition={{ duration: 1.6, ease: [0.22, 1, 0.36, 1] }}
  >
    <motion.span
      aria-hidden="true"
      className="tulip-opening-aura"
      animate={{ opacity: [0.12, 0.2, 0.12], scale: [0.99, 1.02, 0.99] }}
      transition={{ duration: 12, repeat: 0, ease: "easeInOut", delay: 0.8 }}
    />
    <motion.img
      src="/images/tolip-logo.png"
      alt="شعار توليب للعناية بالبشرة والجسم"
      className={`${className} tulip-opening-logo`}
      animate={{
        y: [0, -2, 0],
        scale: [1, 1.012, 1],
      }}
      transition={{
        y: { duration: 9, repeat: Infinity, ease: "easeInOut", delay: 1 },
        scale: { duration: 10, repeat: Infinity, ease: "easeInOut", delay: 1 },
      }}
      width="420"
      height="420"
      decoding="async"
      onError={(event) => {
        // Keep the existing opening screen working if the uploaded logo is unavailable.
        const image = event.currentTarget;
        if (image.dataset.fallbackApplied !== 'true') {
          image.dataset.fallbackApplied = 'true';
          image.src = '/tulip-original-logo.svg';
        }
      }}
    />
    <motion.span
      aria-hidden="true"
      className="tulip-opening-shimmer"
      animate={{ x: ['-130%', '360%'], opacity: [0, 0.26, 0] }}
      transition={{ duration: 1.8, repeat: 0, ease: "easeInOut", delay: 1.8 }}
    />
  </motion.span>
);
