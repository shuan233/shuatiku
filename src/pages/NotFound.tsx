import { Link } from 'react-router-dom';
import { Icon } from '../components/icons.tsx';
import { useDocumentTitle } from '../lib/useApi.ts';

export function NotFound() {
  useDocumentTitle('页面不存在');
  return (
    <div className="page-enter mx-auto flex max-w-md flex-col items-center py-20 text-center">
      <div className="flex h-14 w-14 items-center justify-center rounded-2xl border border-line bg-surface text-ink-3">
        <Icon name="compass" size={24} />
      </div>
      <h1 className="mt-5 font-serif text-[24px] font-semibold text-ink">这个页面不存在</h1>
      <p className="mt-2 text-[13px] text-ink-2">链接可能写错了，或者对应的章节/知识点已被调整。</p>
      <div className="mt-5 flex gap-2">
        <Link to="/" className="btn btn-primary btn-sm">回到首页</Link>
        <Link to="/course" className="btn btn-secondary btn-sm">课程目录</Link>
      </div>
    </div>
  );
}
