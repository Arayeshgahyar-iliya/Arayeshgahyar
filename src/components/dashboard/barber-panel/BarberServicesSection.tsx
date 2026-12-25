import React from 'react';
import { type BarberDashboardPayload } from '../../../lib/api';

interface BarberServicesSectionProps {
  data: NonNullable<BarberDashboardPayload | null>;
  serviceDrafts: Record<string, {
          name: string;
          mins: string;
          price: string;
      }>;
  setServiceDrafts: React.Dispatch<React.SetStateAction<Record<string, {
          name: string;
          mins: string;
          price: string;
      }>>>;
  newSvcName: string;
  setNewSvcName: React.Dispatch<React.SetStateAction<string>>;
  newSvcMins: string;
  setNewSvcMins: React.Dispatch<React.SetStateAction<string>>;
  newSvcPrice: string;
  setNewSvcPrice: React.Dispatch<React.SetStateAction<string>>;
  addingService: boolean;
  busyServiceId: string | null;
  handleAddService: (e: React.FormEvent) => Promise<void>;
  handleSaveService: (id: string) => Promise<void>;
  handleDeleteService: (id: string) => Promise<void>;
}

export function BarberServicesSection({
  data,
  serviceDrafts,
  setServiceDrafts,
  newSvcName,
  setNewSvcName,
  newSvcMins,
  setNewSvcMins,
  newSvcPrice,
  setNewSvcPrice,
  addingService,
  busyServiceId,
  handleAddService,
  handleSaveService,
  handleDeleteService,
}: BarberServicesSectionProps) {
  return (
    <section className="flex flex-col gap-gutter-md">
      <h2 className="font-headline text-headline-md text-pearl">مدیریت خدمات و قیمت</h2>

      <form
        onSubmit={handleAddService}
        className="bg-surface-container border border-outline-variant rounded-xl p-4 grid grid-cols-1 sm:grid-cols-4 gap-3 items-end"
      >
        <div className="flex flex-col gap-1 sm:col-span-2">
          <label className="font-label text-label-sm text-on-surface-variant">عنوان خدمت جدید</label>
          <input
            type="text"
            required
            placeholder="مثلاً کراتین و احیای مو"
            value={newSvcName}
            onChange={(e) => setNewSvcName(e.target.value)}
            className="min-h-[44px] px-3 bg-surface-container-low border border-outline-variant rounded-md text-on-surface"
          />
        </div>
        <div className="grid grid-cols-2 gap-2">
          <div className="flex flex-col gap-1">
            <label className="font-label text-label-sm text-on-surface-variant">مدت (دقیقه)</label>
            <input
              type="number"
              min={5}
              max={480}
              value={newSvcMins}
              onChange={(e) => setNewSvcMins(e.target.value)}
              className="min-h-[44px] px-2.5 bg-surface-container-low border border-outline-variant rounded-md text-on-surface tabular-nums"
            />
          </div>
          <div className="flex flex-col gap-1">
            <label className="font-label text-label-sm text-on-surface-variant">قیمت (تومان)</label>
            <input
              type="number"
              step={10000}
              value={newSvcPrice}
              onChange={(e) => setNewSvcPrice(e.target.value)}
              className="min-h-[44px] px-2.5 bg-surface-container-low border border-outline-variant rounded-md text-on-surface tabular-nums"
            />
          </div>
        </div>
        <button
          type="submit"
          disabled={addingService}
          className="min-h-[44px] px-5 rounded-full bg-primary text-on-primary font-label text-label-md disabled:opacity-60"
        >
          {addingService ? 'در حال ثبت...' : 'افزودن خدمت'}
        </button>
      </form>

      <div className="bg-surface-container border border-outline-variant rounded-lg overflow-x-auto">
        <table className="w-full text-right text-body-md min-w-[600px]">
          <thead className="bg-surface-container-low border-b border-outline-variant text-on-surface-variant font-label text-label-md">
            <tr>
              <th className="p-4">نام خدمت</th>
              <th className="p-4">مدت (دقیقه)</th>
              <th className="p-4">قیمت (تومان)</th>
              <th className="p-4">عملیات</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-outline-variant tabular-nums">
            {data.services.map((svc) => {
              const draft = serviceDrafts[svc.id] || {
                name: svc.name,
                mins: String(svc.duration_mins),
                price: String(svc.price),
              };
              return (
                <tr key={svc.id}>
                  <td className="p-3">
                    <input
                      type="text"
                      aria-label={`عنوان ${svc.name}`}
                      value={draft.name}
                      onChange={(e) =>
                        setServiceDrafts((prev) => ({
                          ...prev,
                          [svc.id]: { ...draft, name: e.target.value },
                        }))
                      }
                      className="w-full min-w-[140px] bg-surface-container-low border border-outline-variant rounded px-2.5 py-2 text-pearl focus:border-primary focus:outline-none"
                    />
                  </td>
                  <td className="p-3">
                    <input
                      type="number"
                      aria-label={`مدت زمان ${svc.name}`}
                      value={draft.mins}
                      onChange={(e) =>
                        setServiceDrafts((prev) => ({
                          ...prev,
                          [svc.id]: { ...draft, mins: e.target.value },
                        }))
                      }
                      className="w-20 bg-surface-container-low border border-outline-variant rounded px-2.5 py-2 text-pearl focus:border-primary focus:outline-none"
                    />
                  </td>
                  <td className="p-3">
                    <input
                      type="number"
                      step={10000}
                      aria-label={`قیمت ${svc.name}`}
                      value={draft.price}
                      onChange={(e) =>
                        setServiceDrafts((prev) => ({
                          ...prev,
                          [svc.id]: { ...draft, price: e.target.value },
                        }))
                      }
                      className="w-32 bg-surface-container-low border border-outline-variant rounded px-2.5 py-2 text-primary focus:border-primary focus:outline-none"
                    />
                  </td>
                  <td className="p-3">
                    <div className="flex items-center gap-2">
                      <button
                        type="button"
                        disabled={busyServiceId === svc.id}
                        onClick={() => void handleSaveService(svc.id)}
                        className="min-h-[40px] px-4 rounded-full bg-primary/15 border border-primary/50 text-primary font-label text-label-sm hover:bg-primary hover:text-on-primary transition-colors disabled:opacity-60"
                      >
                        {busyServiceId === svc.id ? 'در حال ذخیره خدمت…' : 'ذخیره خدمت'}
                      </button>
                      <button
                        type="button"
                        disabled={busyServiceId === svc.id}
                        onClick={() => void handleDeleteService(svc.id)}
                        className="min-h-[40px] px-3 rounded-full bg-surface-container-low border border-outline-variant text-error font-label text-label-sm hover:border-error disabled:opacity-60"
                      >
                        حذف
                      </button>
                    </div>
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
    </section>
  );
}
