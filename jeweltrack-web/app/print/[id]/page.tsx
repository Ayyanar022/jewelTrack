'use client';

import BillTemplate from '@/components/app_component/BillTemplate';
import api from '@/lib/axios';
import { useQuery } from '@tanstack/react-query';
import { use, useEffect, useRef } from 'react';
import { Printer, ArrowLeft } from 'lucide-react';
import { useRouter } from 'next/navigation';

export default function PrintBillPage({ params }: { params: Promise<{ id: string }> }) {
  const resolvedParams = use(params);
  const printed = useRef(false);
  const router = useRouter();

  const { data: bill, isLoading: billLoading, error } = useQuery({
    queryKey: ['bill', resolvedParams.id],
    queryFn: () => api.get(`/bill/${resolvedParams.id}`).then((r) => r.data),
  });

  const { data: shop } = useQuery({
    queryKey: ['shop-profile'],
    queryFn: () => api.get('/settings/shop-profile').then((r) => r.data),
    staleTime: Infinity,
  });

  useEffect(() => {
    if (!bill) return;
    if (printed.current) return;
    printed.current = true;

    let timer: ReturnType<typeof setTimeout>;
    const rafId = requestAnimationFrame(() => {
      timer = setTimeout(() => {
        window.print();
      }, 200);
    });

    return () => {
      cancelAnimationFrame(rafId);
      if (timer) clearTimeout(timer);
    };
  }, [bill]);

  if (billLoading) {
    return (
      <div style={{ padding: 24, fontFamily: 'sans-serif', fontSize: 14 }}>
        Preparing invoice...
      </div>
    );
  }

  if (error || !bill) {
    return (
      <div style={{ padding: 24, fontFamily: 'sans-serif', fontSize: 14, color: '#dc2626' }}>
        Unable to load invoice for printing.
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-slate-100 print:bg-white">
      <div className="print:hidden sticky top-0 z-10 bg-white border-b border-slate-200 px-4 py-2.5 flex items-center justify-between shadow-2xs">
        <button
          type="button"
          onClick={() => (window.history.length > 1 ? router.back() : window.close())}
          className="inline-flex items-center gap-1.5 text-xs font-bold text-slate-700 hover:text-slate-900 px-3 py-1.5 rounded-lg border border-slate-300 bg-white hover:bg-slate-50 cursor-pointer"
        >
          <ArrowLeft className="w-3.5 h-3.5" />
          <span>Back</span>
        </button>
        <button
          type="button"
          onClick={() => window.print()}
          className="inline-flex items-center gap-1.5 text-xs font-bold text-white bg-slate-900 hover:bg-slate-800 px-4 py-1.5 rounded-lg cursor-pointer"
        >
          <Printer className="w-3.5 h-3.5" />
          <span>Print Invoice</span>
        </button>
      </div>

      <div id="printable-bill-invoice" className="print-page mx-auto my-4 print:my-0 bg-white shadow-sm print:shadow-none">
        <BillTemplate data={bill} shop={shop} />
      </div>
    </div>
  );
}
