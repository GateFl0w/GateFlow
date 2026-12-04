import React from 'react';
import { AnimatePresence, motion, useReducedMotion } from 'framer-motion';
import { Compass } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { Route, Routes, useLocation, useNavigate } from 'react-router-dom';
import { EmptyState } from '../components/ui/EmptyState';
import { AllocatorPage } from '../features/allocator/AllocatorPage';
import { BenchmarkPage } from '../features/benchmark/BenchmarkPage';
import { HomePage } from '../features/home/HomePage';
import { PassportDetailPage } from '../features/passports/PassportDetailPage';
import { PassportsListPage } from '../features/passports/PassportsListPage';
import { RadarPage } from '../features/radar/RadarPage';
import { ReceivingPage } from '../features/receiving/ReceivingPage';
import { RoomsPage } from '../features/rooms/RoomsPage';

const NotFoundPage: React.FC = () => {
  const { t } = useTranslation();
  const navigate = useNavigate();

  return (
    <EmptyState
      icon={Compass}
      title={t('pages.notFound')}
      help="The requested route does not exist in GateFlow."
      actionLabel={t('actions.backHome')}
      onAction={() => navigate('/')}
    />
  );
};

export const AppRouter: React.FC = () => {
  const location = useLocation();
  const prefersReduced = useReducedMotion();

  return (
    <AnimatePresence mode="wait">
      <motion.div
        key={location.pathname}
        initial={prefersReduced ? { opacity: 0 } : { opacity: 0, y: 8 }}
        animate={prefersReduced ? { opacity: 1 } : { opacity: 1, y: 0 }}
        exit={
          prefersReduced
            ? { opacity: 0, transition: { duration: 0.12 } }
            : { opacity: 0, transition: { duration: 0.1 } }
        }
        transition={
          prefersReduced
            ? { duration: 0.12 }
            : { duration: 0.22, ease: [0.2, 0.8, 0.2, 1] }
        }
      >
        <Routes location={location}>
          <Route path="/" element={<HomePage />} />
          <Route path="/radar" element={<RadarPage />} />
          <Route path="/allocator" element={<AllocatorPage />} />
          <Route path="/receiving" element={<ReceivingPage />} />
          <Route path="/rooms" element={<RoomsPage />} />
          <Route path="/passports" element={<PassportsListPage />} />
          <Route path="/passports/:id" element={<PassportDetailPage />} />
          <Route path="/benchmark" element={<BenchmarkPage />} />
          <Route path="*" element={<NotFoundPage />} />
        </Routes>
      </motion.div>
    </AnimatePresence>
  );
};
