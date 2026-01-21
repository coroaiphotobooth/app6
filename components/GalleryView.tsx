import React, { useEffect, useState, useCallback, memo } from 'react';
import { Trash2, Copy, Monitor, Maximize2, FlaskConical, RefreshCw, CloudOff, AlertTriangle, FolderPlus, Folder, Filter, Plus, ArrowLeft, LayoutGrid, FolderOpen, Pencil, Loader2, HardDrive, Image as ImageIcon, ChevronRight } from 'lucide-react';
import { GalleryItem, AspectRatio, ModelChoice } from '../types';
import { getGalleryItems, deleteGalleryItem, saveGalleryItem } from '../services/storageService';
import { MODEL_LABELS } from '../constants';

interface GalleryViewProps {
  onCopyToast: (msg: string) => void;
  onNavigateToSample: (data: { prompt: string; aspectRatio: AspectRatio; modelChoice: ModelChoice }) => void;
  items: GalleryItem[];
  setItems: React.Dispatch<React.SetStateAction<GalleryItem[]>>;
  isLoaded: boolean;
  setIsLoaded: React.Dispatch<React.SetStateAction<boolean>>;
  availableGroups: string[];
  onAddGroup: (name: string) => void;
  onDeleteGroup: (name: string) => void;
  onRenameGroup: (oldName: string, newName: string) => void;
}

const CACHE_KEY = 'COROAI_GALLERY_CACHE';

// --- HELPERS ---
const getAspectRatioClass = (ratio: AspectRatio) => {
  switch (ratio) {
    case AspectRatio.PORTRAIT: return 'aspect-[9/16]';
    case AspectRatio.LANDSCAPE: return 'aspect-[16/9]';
    case AspectRatio.PRINT_PORTRAIT: return 'aspect-[3/4]';
    case AspectRatio.PRINT_LANDSCAPE: return 'aspect-[4/3]';
    default: return 'aspect-square';
  }
};

const safeModelLabel = (model: ModelChoice) => {
    const label = MODEL_LABELS[model];
    return label ? label.replace('Gemini ', '') : "Unknown";
};

const saveToCache = (items: GalleryItem[]) => {
    try {
        // Cache hanya metadata 50 item terakhir agar localStorage tidak meledak
        localStorage.setItem(CACHE_KEY, JSON.stringify(items.slice(0, 50)));
    } catch (e: any) {
        console.warn("Cache error", e);
    }
};

const processInBatches = async <T,>(items: T[], batchSize: number, fn: (item: T) => Promise<void>) => {
    for (let i = 0; i < items.length; i += batchSize) {
        await Promise.all(items.slice(i, i + batchSize).map(fn));
    }
};

/**
 * Mengubah URL Drive (view) menjadi URL Thumbnail yang lebih cepat & stabil.
 * Input: https://drive.google.com/uc?export=view&id=XXXXX
 * Output: https://drive.google.com/thumbnail?id=XXXXX&sz=w800
 */
const optimizeImageUrl = (url: string, size = 'w800') => {
    if (!url) return '';
    // Jika Base64, kembalikan langsung
    if (url.startsWith('data:')) return url;
    
    // Jika URL Google Drive
    if (url.includes('drive.google.com') && url.includes('id=')) {
        const match = url.match(/id=([^&]+)/);
        if (match && match[1]) {
            return `https://drive.google.com/thumbnail?id=${match[1]}&sz=${size}`;
        }
    }
    return url;
};

// --- SUB-COMPONENTS (MEMOIZED FOR SPEED) ---

const DeleteButton = memo(({ id, onDelete }: { id: string, onDelete: (id: string) => void }) => {
    const [step, setStep] = useState<'idle' | 'confirm'>('idle');

    useEffect(() => {
        if (step === 'confirm') {
            const timer = setTimeout(() => setStep('idle'), 3000);
            return () => clearTimeout(timer);
        }
    }, [step]);

    return (
        <button
            onClick={(e) => {
                e.stopPropagation();
                if (step === 'idle') setStep('confirm');
                else onDelete(id);
            }}
            className={`py-1.5 px-2 rounded border transition-all flex items-center justify-center gap-1.5 text-[10px] font-medium w-full
                ${step === 'confirm' 
                    ? 'bg-red-600 text-white border-red-500 animate-pulse' 
                    : 'bg-red-500/10 text-red-400 border-red-500/20 hover:bg-red-500/80 hover:text-white hover:border-red-500'}`}
        >
            {step === 'confirm' ? <><AlertTriangle size={10} /> Yakin?</> : <><Trash2 size={10} /> Hapus</>}
        </button>
    );
});

// Kartu Foto yang di-Memoize agar tidak re-render saat parent berubah state
const GalleryCard = memo(({ item, onMove, onSample, onDelete, onCopy }: { 
    item: GalleryItem, 
    onMove: (i: GalleryItem) => void, 
    onSample: (d: any) => void, 
    onDelete: (id: string) => void,
    onCopy: (t: string) => void
}) => {
    const [imgLoaded, setImgLoaded] = useState(false);
    const [imgError, setImgError] = useState(false);
    
    // Gunakan thumbnail untuk display di grid agar cepat
    const displayUrl = optimizeImageUrl(item.resultDataUrl, 'w600'); 

    const openImage = () => {
        const win = window.open();
        // Untuk full view, kita coba tampilkan gambar asli, tapi jika gagal load di tab baru, user bisa download
        if (win) win.document.write(`<body style="margin:0;background:#0f172a;display:flex;align-items:center;justify-content:center;height:100vh;"><img src="${displayUrl}" style="max-width:100%;max-height:100%;object-fit:contain;" /></body>`);
    };

    return (
        <div className="bg-cyber-800/50 backdrop-blur-md border border-cyber-700/50 rounded-lg overflow-hidden flex flex-col group hover:border-cyber-500/50 transition-all hover:shadow-lg hover:shadow-cyber-500/10 h-full relative content-visibility-auto">
            <div className={`relative w-full ${getAspectRatioClass(item.aspectRatio)} bg-black overflow-hidden border-b border-cyber-700/30`}>
                {/* Loading State Skeleton */}
                {!imgLoaded && !imgError && (
                    <div className="absolute inset-0 flex items-center justify-center bg-cyber-900 animate-pulse z-0">
                        <ImageIcon size={24} className="text-cyber-800" />
                    </div>
                )}
                
                {/* Error State */}
                {imgError && (
                    <div className="absolute inset-0 flex flex-col items-center justify-center bg-cyber-900 z-10 text-slate-500">
                        <AlertTriangle size={20} />
                        <span className="text-[10px] mt-1">Gagal Load</span>
                    </div>
                )}

                <img 
                    src={displayUrl} 
                    alt={item.title} 
                    loading="lazy"
                    decoding="async"
                    referrerPolicy="no-referrer"
                    onLoad={() => setImgLoaded(true)}
                    onError={() => setImgError(true)}
                    className={`w-full h-full object-contain bg-black/50 transition-opacity duration-500 ${imgLoaded ? 'opacity-100' : 'opacity-0'}`}
                />
                
                <div className="absolute bottom-2 right-2 opacity-0 group-hover:opacity-100 transition-opacity flex flex-col gap-2 z-20">
                    <button onClick={() => onMove(item)} className="p-1.5 bg-cyber-600/80 rounded-md text-white hover:bg-cyber-500 border border-cyber-400/30 backdrop-blur-md shadow-lg"><FolderPlus size={14} /></button>
                    <button onClick={() => onSample({ prompt: item.prompt, aspectRatio: item.aspectRatio, modelChoice: item.modelChoice })} className="p-1.5 bg-cyber-600/80 rounded-md text-white hover:bg-cyber-500 border border-cyber-400/30 backdrop-blur-md shadow-lg"><FlaskConical size={14} /></button>
                    <button onClick={openImage} className="p-1.5 bg-black/60 rounded-md text-cyber-400 hover:text-white hover:bg-cyber-600 border border-white/10 backdrop-blur-md shadow-lg"><Maximize2 size={14} /></button>
                </div>
            </div>
            <div className="p-2.5 flex flex-col flex-1 gap-2">
                 <div>
                    <h3 className="font-bold text-white text-xs sm:text-sm leading-tight truncate">{item.title || "Untitled"}</h3>
                    <div className="flex items-center gap-2 text-[9px] text-cyber-300 mt-1 font-mono opacity-80">
                        <span className="truncate"><Monitor size={8} className="inline mr-1"/>{safeModelLabel(item.modelChoice)}</span>
                    </div>
                 </div>
                 <div className="bg-cyber-900/40 p-2 rounded border border-cyber-700/30 flex-1">
                    <p className="text-[10px] text-slate-300 italic line-clamp-2">"{item.prompt}"</p>
                 </div>
                 <div className="grid grid-cols-2 gap-1.5 mt-auto">
                    <button onClick={() => onCopy(item.prompt)} className="py-1.5 px-2 rounded bg-cyber-700/30 text-cyber-300 border border-cyber-700/50 hover:bg-cyber-500/20 hover:text-white flex items-center justify-center gap-1.5 text-[10px] font-medium"><Copy size={10} /> Copy</button>
                    <DeleteButton id={item.id} onDelete={onDelete} />
                 </div>
            </div>
        </div>
    );
});

// Skeleton Loader untuk memberikan ilusi instant loading
const SkeletonGrid = () => (
    <div className="grid grid-cols-2 md:grid-cols-3 lg:grid-cols-4 xl:grid-cols-5 gap-3 pb-20">
        {Array.from({ length: 10 }).map((_, i) => (
            <div key={i} className="bg-cyber-800/30 border border-cyber-700/30 rounded-lg overflow-hidden flex flex-col h-full animate-pulse">
                <div className="aspect-[3/4] bg-cyber-700/20" />
                <div className="p-2 gap-2 flex flex-col">
                    <div className="h-4 bg-cyber-700/30 rounded w-3/4" />
                    <div className="h-10 bg-cyber-700/20 rounded w-full" />
                </div>
            </div>
        ))}
    </div>
);

// --- MAIN COMPONENT ---

const GalleryView: React.FC<GalleryViewProps> = ({ 
    onCopyToast, 
    onNavigateToSample,
    items,
    setItems,
    isLoaded,
    setIsLoaded,
    availableGroups,
    onAddGroup,
    onDeleteGroup,
    onRenameGroup
}) => {
  // --- STATE ---
  const [isSyncing, setIsSyncing] = useState(false);
  const [processingMsg, setProcessingMsg] = useState<string | null>(null);
  const [activeTab, setActiveTab] = useState<'main' | 'all'>('main');
  const [openFolder, setOpenFolder] = useState<string | null>(null);
  
  // Progressive Rendering
  const [visibleLimit, setVisibleLimit] = useState(24);

  // Modals
  const [showAddGroupModal, setShowAddGroupModal] = useState(false);
  const [showRenameGroupModal, setShowRenameGroupModal] = useState(false);
  const [groupToRename, setGroupToRename] = useState<{old: string, new: string} | null>(null);
  const [itemToMove, setItemToMove] = useState<GalleryItem | null>(null);
  const [newGroupName, setNewGroupName] = useState('');

  // --- OPTIMIZED LOADING LOGIC ---
  useEffect(() => {
      // Reset limit saat tab/folder berubah
      setVisibleLimit(24);
  }, [items, activeTab, openFolder]);

  useEffect(() => {
      const totalItems = activeTab === 'all' 
          ? items.length 
          : (openFolder ? items.filter(i => (openFolder === '__uncategorized__' ? !i.group : i.group === openFolder)).length : 0);

      if (visibleLimit < totalItems) {
          let rafId: number;
          const loadMore = () => {
              setVisibleLimit(prev => Math.min(prev + 24, totalItems)); 
          };
          const timeout = setTimeout(() => {
              rafId = requestAnimationFrame(loadMore);
          }, 10);
          return () => {
              clearTimeout(timeout);
              cancelAnimationFrame(rafId);
          };
      }
  }, [visibleLimit, items, activeTab, openFolder]);

  const loadItems = useCallback(async (force = false) => {
    // 1. Instant Cache Load
    if (!isLoaded && !force) {
        const cachedData = localStorage.getItem(CACHE_KEY);
        if (cachedData) {
            try {
                const parsed = JSON.parse(cachedData);
                if (Array.isArray(parsed) && parsed.length > 0) setItems(parsed);
            } catch (e) { console.error("Cache error", e); }
        }
    }

    // 2. Background Sync
    setIsSyncing(true);
    try {
      const galleryData = await getGalleryItems();
      const sorted = galleryData.sort((a, b) => b.createdAt - a.createdAt);
      setItems(sorted); 
      setIsLoaded(true);
      saveToCache(sorted);
    } catch (e) { console.error("Sync error", e); } 
    finally { setIsSyncing(false); }
  }, [isLoaded, setItems, setIsLoaded]);

  useEffect(() => { loadItems(); }, [loadItems]);

  // --- ACTIONS ---
  const handleDeleteItem = useCallback(async (id: string) => {
    onCopyToast("Menghapus item...");
    setItems(prev => {
        const next = prev.filter(item => item.id !== id);
        saveToCache(next);
        return next;
    });
    try { await deleteGalleryItem(id); } catch (err) { alert("Gagal hapus server"); }
  }, [onCopyToast, setItems]);

  const handleCopyPrompt = useCallback((prompt: string) => {
    navigator.clipboard.writeText(prompt);
    onCopyToast("Prompt disalin!");
  }, [onCopyToast]);

  const handleRenameFolderInit = (groupName: string) => {
    setGroupToRename({ old: groupName, new: groupName });
    setShowRenameGroupModal(true);
  };

  const handleRenameFolderConfirm = async () => {
      if (!groupToRename?.new.trim() || groupToRename.old === groupToRename.new) return setShowRenameGroupModal(false);
      const { old: oldName, new: newName } = groupToRename;
      const itemsToUpdate = items.filter(i => i.group === oldName);
      
      setShowRenameGroupModal(false);
      setProcessingMsg("Menyimpan nama baru...");
      
      try {
          // ATOMIC UPDATE VIA APP.TSX
          onRenameGroup(oldName, newName);
          
          setItems(prev => {
              const updated = prev.map(i => i.group === oldName ? { ...i, group: newName } : i);
              saveToCache(updated);
              return updated;
          });
          
          // Background sync to server
          await processInBatches(itemsToUpdate, 3, async (item) => await saveGalleryItem({ ...item, group: newName }));
          onCopyToast("Folder diubah!");
      } catch (e) { alert("Error sync"); } finally { setProcessingMsg(null); }
  };

  const handleDeleteFolderDeep = async (groupName: string) => {
      const itemsToDelete = items.filter(i => i.group === groupName);
      if (!confirm(`HAPUS FOLDER "${groupName}"?\n${itemsToDelete.length} foto akan hilang permanen.`)) return;

      setProcessingMsg("Menghapus permanen...");
      try {
          setItems(prev => {
              const remaining = prev.filter(i => i.group !== groupName);
              saveToCache(remaining);
              return remaining;
          });
          onDeleteGroup(groupName);
          // Hapus satu per satu agar script tidak timeout
          await processInBatches(itemsToDelete, 5, async (item) => await deleteGalleryItem(item.id));
          onCopyToast("Folder dihapus.");
      } catch (e) { alert("Error hapus data"); } finally { setProcessingMsg(null); }
  };

  const handleMoveItem = async (targetGroup: string) => {
      if (!itemToMove) return;
      const updatedItem = { ...itemToMove, group: targetGroup || undefined };
      setItems(prev => {
          const next = prev.map(i => i.id === itemToMove.id ? updatedItem : i);
          saveToCache(next);
          return next;
      });
      setItemToMove(null);
      onCopyToast("Dipindahkan.");
      try { await saveGalleryItem(updatedItem); } catch (e) { console.error(e); }
  };

  // --- RENDER HELPERS ---
  const ItemsGrid = useCallback(({ displayItems }: { displayItems: GalleryItem[] }) => {
      if (displayItems.length === 0) {
          if (isSyncing && !isLoaded) return <SkeletonGrid />;
          return (
            <div className="flex flex-col items-center justify-center py-20 text-slate-500 opacity-60">
                 <CloudOff size={48} className="mb-2"/> <p className="text-sm">Folder Kosong</p>
            </div>
        );
      }
      const visibleItems = displayItems.slice(0, visibleLimit);
      return (
        <div className="grid grid-cols-2 md:grid-cols-3 lg:grid-cols-4 xl:grid-cols-5 gap-3 pb-20">
            {visibleItems.map((item) => (
                <GalleryCard 
                    key={item.id} 
                    item={item} 
                    onMove={setItemToMove}
                    onSample={onNavigateToSample}
                    onDelete={handleDeleteItem}
                    onCopy={handleCopyPrompt}
                />
            ))}
            {visibleLimit < displayItems.length && <div className="col-span-full flex justify-center py-4"><Loader2 className="animate-spin text-cyber-500"/></div>}
        </div>
      );
  }, [visibleLimit, isSyncing, isLoaded, onNavigateToSample, handleDeleteItem, handleCopyPrompt]);

  const renderFolderGrid = () => {
      const uncategorizedCount = items.filter(i => !i.group).length;
      return (
          <div className="grid grid-cols-2 md:grid-cols-3 lg:grid-cols-4 gap-4 pb-20 pt-4">
               {/* BUTTON BUAT FOLDER: Minimalis, Hapus Background Lingkaran */}
               <button onClick={() => setShowAddGroupModal(true)} className="aspect-[4/3] rounded-xl border border-cyber-800 bg-cyber-900/20 hover:bg-cyber-800/40 hover:border-cyber-500 transition-all flex flex-col items-center justify-center gap-1 group">
                   <Plus size={32} className="text-cyber-700 group-hover:text-cyber-400 transition-all duration-300" />
                   <span className="text-[10px] font-medium tracking-widest text-cyber-700 group-hover:text-cyber-400 uppercase">New Folder</span>
               </button>

               {availableGroups.map(group => {
                   const groupItems = items.filter(i => i.group === group);
                   // Gunakan optimizeImageUrl agar cover folder muncul
                   const preview = groupItems[0]?.resultDataUrl ? optimizeImageUrl(groupItems[0].resultDataUrl, 'w400') : null;
                   
                   return (
                       <div key={group} onClick={() => setOpenFolder(group)} className="relative aspect-[4/3] rounded-xl border border-cyber-700/50 bg-cyber-900/40 overflow-hidden cursor-pointer group hover:border-cyber-500 hover:shadow-[0_0_20px_rgba(6,182,212,0.15)] transition-all">
                           {/* BACKGROUND: Clean Image or Icon */}
                           {preview ? (
                               <img 
                                    src={preview} 
                                    loading="lazy" 
                                    referrerPolicy="no-referrer"
                                    className="absolute inset-0 w-full h-full object-cover opacity-80 group-hover:opacity-100 group-hover:scale-105 transition-all duration-500" 
                               />
                           ) : (
                               <div className="absolute inset-0 flex items-center justify-center bg-cyber-900">
                                   <Folder size={40} className="text-cyber-800 group-hover:text-cyber-600 transition-colors" />
                               </div>
                           )}

                           {/* TEXT AREA: Gradient halus, tanpa strip block */}
                           <div className="absolute bottom-0 left-0 right-0 p-3 bg-gradient-to-t from-black/90 via-black/40 to-transparent pt-8 flex items-end justify-between gap-2">
                               <h3 className="text-white font-bold text-sm truncate drop-shadow-md">{group}</h3>
                               <span className="text-[9px] text-white/80 font-mono drop-shadow-md">{groupItems.length} items</span>
                           </div>

                           {/* ACTION BUTTONS: Floating Top Right */}
                           <div className="absolute top-2 right-2 flex gap-1 opacity-0 group-hover:opacity-100 transition-opacity z-10">
                               <button onClick={(e) => { e.stopPropagation(); handleRenameFolderInit(group); }} className="p-1.5 rounded-lg bg-black/60 text-slate-400 hover:text-white border border-white/10 backdrop-blur"><Pencil size={12} /></button>
                               <button onClick={(e) => { e.stopPropagation(); handleDeleteFolderDeep(group); }} className="p-1.5 rounded-lg bg-black/60 text-slate-400 hover:text-red-400 border border-white/10 backdrop-blur"><Trash2 size={12} /></button>
                           </div>
                       </div>
                   )
               })}

               {/* UNCATEGORIZED: Minimal Style */}
               {uncategorizedCount > 0 && (
                   <div onClick={() => setOpenFolder('__uncategorized__')} className="relative aspect-[4/3] rounded-xl border border-dashed border-slate-700 bg-slate-900/20 overflow-hidden cursor-pointer group hover:border-slate-500 transition-all">
                        <div className="absolute inset-0 flex items-center justify-center opacity-10"><Filter size={40} className="text-slate-500"/></div>
                        
                        <div className="absolute bottom-0 left-0 right-0 p-3 flex items-end justify-between gap-2">
                            <h3 className="text-slate-400 font-medium text-sm truncate flex-1 italic">Uncategorized</h3>
                            <span className="text-[9px] text-slate-500 font-mono px-1.5 py-0.5 rounded border border-white/5">{uncategorizedCount}</span>
                        </div>
                   </div>
               )}
          </div>
      );
  };

  return (
    <div className="h-full overflow-hidden flex flex-col relative">
      {processingMsg && (
          <div className="absolute inset-0 z-50 bg-black/80 backdrop-blur-sm flex flex-col items-center justify-center text-white animate-in fade-in duration-200">
              <Loader2 size={48} className="text-cyber-500 animate-spin mb-4" /><h3 className="text-lg font-bold">Memproses...</h3><p className="text-sm text-cyber-400">{processingMsg}</p>
          </div>
      )}

      <div className="flex-none pb-4 border-b border-cyber-700/30 mb-4">
          <div className="flex items-center gap-4 overflow-x-auto no-scrollbar">
              <button onClick={() => { setActiveTab('main'); setOpenFolder(null); }} className={`flex items-center gap-2 text-sm font-bold uppercase tracking-wider pb-1 transition-all border-b-2 whitespace-nowrap ${activeTab === 'main' ? 'text-cyber-400 border-cyber-500' : 'text-slate-500 border-transparent hover:text-slate-300'}`}><FolderOpen size={16} /> Main</button>
              <button onClick={() => { setActiveTab('all'); setOpenFolder(null); }} className={`flex items-center gap-2 text-sm font-bold uppercase tracking-wider pb-1 transition-all border-b-2 whitespace-nowrap ${activeTab === 'all' ? 'text-cyber-400 border-cyber-500' : 'text-slate-500 border-transparent hover:text-slate-300'}`}><LayoutGrid size={16} /> All Photos</button>
              
              {/* BREADCRUMB: Folder Title Moved Here */}
              {activeTab === 'main' && openFolder && (
                 <div className="flex items-center gap-2 animate-in fade-in slide-in-from-left-5 duration-300 whitespace-nowrap">
                     <div className="h-4 w-px bg-slate-700/50 mx-1"></div>
                     <div className="flex items-center gap-2 text-cyber-400 font-bold uppercase text-sm tracking-wider">
                        <ChevronRight size={14} className="text-slate-600" />
                        <FolderOpen size={16} />
                        <span>{openFolder === '__uncategorized__' ? 'Uncategorized' : openFolder}</span>
                     </div>
                 </div>
              )}

              <div className="ml-auto flex items-center gap-3 pl-4">
                 {isSyncing ? <div className="flex items-center gap-1.5 text-[10px] text-cyber-500 animate-pulse bg-cyber-900/50 px-2 py-1 rounded-full border border-cyber-800"><RefreshCw size={10} className="animate-spin" /> Sync</div> : <div className="flex items-center gap-1.5 text-[10px] text-slate-500 bg-slate-900/50 px-2 py-1 rounded-full border border-slate-800"><HardDrive size={10} /> Ready</div>}
                 <button onClick={() => loadItems(true)} className="p-1.5 text-slate-500 hover:text-cyber-400 transition-colors"><RefreshCw size={14} className={isSyncing ? "animate-spin" : ""} /></button>
              </div>
          </div>
      </div>

      <div className="flex-1 overflow-y-auto pr-2 custom-scrollbar relative">
        {/* Render Skeleton jika data kosong tapi sedang sync */}
        {(!isLoaded && items.length === 0 && isSyncing) ? <SkeletonGrid /> : (
             <>
                {activeTab === 'main' && !openFolder && renderFolderGrid()}
                {activeTab === 'main' && openFolder && (
                    <div className="animate-in slide-in-from-right-5 fade-in duration-300 pt-2">
                        {/* Old Header Removed, only ItemsGrid remains */}
                        <ItemsGrid displayItems={openFolder === '__uncategorized__' ? items.filter(i => !i.group) : items.filter(i => i.group === openFolder)} />
                    </div>
                )}
                {activeTab === 'all' && <ItemsGrid displayItems={items} />}
             </>
        )}
      </div>

      {showAddGroupModal && (
          <div className="absolute inset-0 z-50 flex items-center justify-center bg-black/80 backdrop-blur-sm p-4">
               <div className="bg-cyber-900 border border-cyber-500 rounded-xl p-4 w-full max-w-xs shadow-2xl">
                    <h3 className="text-white font-bold mb-3 flex items-center gap-2"><FolderPlus size={16} className="text-cyber-500"/> Buat Group Baru</h3>
                    <input type="text" autoFocus value={newGroupName} onChange={(e) => setNewGroupName(e.target.value)} placeholder="Nama Group..." className="w-full bg-cyber-800 border border-cyber-700 rounded-lg p-2 text-sm text-white focus:border-cyber-500 outline-none mb-3" />
                    <div className="flex gap-2 justify-end"><button onClick={() => setShowAddGroupModal(false)} className="px-3 py-1.5 rounded text-xs text-slate-400">Batal</button><button onClick={() => { if(newGroupName.trim()) { onAddGroup(newGroupName.trim()); setNewGroupName(''); setShowAddGroupModal(false); }}} className="px-4 py-1.5 rounded text-xs bg-cyber-500 text-white font-bold">Buat</button></div>
               </div>
          </div>
      )}

      {showRenameGroupModal && groupToRename && (
          <div className="absolute inset-0 z-50 flex items-center justify-center bg-black/80 backdrop-blur-sm p-4">
               <div className="bg-cyber-900 border border-cyber-500 rounded-xl p-4 w-full max-w-xs shadow-2xl">
                    <h3 className="text-white font-bold mb-3 flex items-center gap-2"><Pencil size={16} className="text-cyber-500"/> Ganti Nama Folder</h3>
                    <input type="text" autoFocus value={groupToRename.new} onChange={(e) => setGroupToRename({...groupToRename, new: e.target.value})} placeholder="Nama Baru..." className="w-full bg-cyber-800 border border-cyber-700 rounded-lg p-2 text-sm text-white focus:border-cyber-500 outline-none mb-3" />
                    <div className="flex gap-2 justify-end"><button onClick={() => setShowRenameGroupModal(false)} className="px-3 py-1.5 rounded text-xs text-slate-400">Batal</button><button onClick={handleRenameFolderConfirm} className="px-4 py-1.5 rounded text-xs bg-cyber-500 text-white font-bold">Simpan</button></div>
               </div>
          </div>
      )}

      {itemToMove && (
          <div className="absolute inset-0 z-50 flex items-center justify-center bg-black/80 backdrop-blur-sm p-4">
               <div className="bg-cyber-900 border border-cyber-500 rounded-xl p-4 w-full max-w-xs shadow-2xl">
                    <h3 className="text-white font-bold mb-3 flex items-center gap-2 truncate"><Folder size={16} className="text-cyber-500"/> Pindahkan Item</h3>
                    <div className="space-y-1 mb-4 max-h-40 overflow-y-auto custom-scrollbar">
                         <button onClick={() => handleMoveItem('')} className={`w-full text-left px-3 py-2 rounded text-xs hover:bg-cyber-800 flex items-center gap-2 ${!itemToMove.group ? 'text-cyber-400 font-bold bg-cyber-900' : 'text-slate-300'}`}><CloudOff size={12}/> Tanpa Group</button>
                         {availableGroups.map(g => (<button key={g} onClick={() => handleMoveItem(g)} className={`w-full text-left px-3 py-2 rounded text-xs hover:bg-cyber-800 flex items-center gap-2 ${itemToMove.group === g ? 'text-cyber-400 font-bold bg-cyber-900' : 'text-slate-300'}`}><Folder size={12}/> {g}</button>))}
                    </div>
                    <button onClick={() => setItemToMove(null)} className="w-full px-3 py-1.5 rounded text-xs text-slate-400 border border-cyber-800 hover:text-white">Batal</button>
               </div>
          </div>
      )}
    </div>
  );
};

export default GalleryView;