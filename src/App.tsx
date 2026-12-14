import { Route, Routes } from 'react-router-dom';
import { AppShell } from './components/AppShell.tsx';
import { ToastHost } from './components/ui.tsx';
import { useStudyHeartbeat } from './lib/studyTime.ts';
import { Dashboard } from './pages/Dashboard.tsx';
import { Course } from './pages/Course.tsx';
import { ChapterPage } from './pages/ChapterPage.tsx';
import { Lesson } from './pages/Lesson.tsx';
import { Practice } from './pages/Practice.tsx';
import { WrongBook } from './pages/WrongBook.tsx';
import { Review } from './pages/Review.tsx';
import { ProgressPage } from './pages/ProgressPage.tsx';
import { PlanPage } from './pages/PlanPage.tsx';
import { SettingsPage } from './pages/SettingsPage.tsx';
import { Vocabulary } from './pages/Vocabulary.tsx';
import { NotFound } from './pages/NotFound.tsx';

export default function App() {
  useStudyHeartbeat();
  return (
    <AppShell>
      <Routes>
        <Route path="/" element={<Dashboard />} />
        <Route path="/course" element={<Course />} />
        <Route path="/course/:chapterId" element={<ChapterPage />} />
        <Route path="/lesson/:kpId" element={<Lesson />} />
        <Route path="/practice" element={<Practice />} />
        <Route path="/wrong" element={<WrongBook />} />
        <Route path="/wrong/review" element={<Review />} />
        <Route path="/progress" element={<ProgressPage />} />
        <Route path="/plan" element={<PlanPage />} />
        <Route path="/settings" element={<SettingsPage />} />
        <Route path="/vocabulary" element={<Vocabulary />} />
        <Route path="*" element={<NotFound />} />
      </Routes>
      <ToastHost />
    </AppShell>
  );
}
