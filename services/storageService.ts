import { GalleryItem } from '../types';

// Key untuk menyimpan URL Script Google di LocalStorage browser
// Bump version to force use of new DEFAULT_SCRIPT_ID
const API_URL_KEY = 'COROAI_GAS_URL_V4';

// DEFAULT CONFIGURATION
// Script ID Updated by User
const DEFAULT_SCRIPT_ID = "AKfycbwUro05PiooVD5zkHkjUYfAeQcSxwHZUvGql0_b3Vnl0yi6raPJGMowGAKUHTr2InDYeg";
const DEFAULT_URL = `https://script.google.com/macros/s/${DEFAULT_SCRIPT_ID}/exec`;

export const getApiUrl = (): string => {
  return localStorage.getItem(API_URL_KEY) || DEFAULT_URL;
};

export const setApiUrl = (url: string) => {
  localStorage.setItem(API_URL_KEY, url);
};

const getUrl = () => {
  const url = getApiUrl();
  if (!url) throw new Error("Google Script URL Error.");
  return url;
};

// --- API FUNCTIONS ---

export const getGalleryItems = async (): Promise<GalleryItem[]> => {
  try {
    // Append timestamp to prevent browser caching
    const response = await fetch(`${getUrl()}?action=get&t=${Date.now()}`, {
      method: 'GET',
    });
    const data = await response.json();
    if (data.error) throw new Error(data.error);
    return data;
  } catch (error) {
    console.error("Failed to load gallery:", error);
    return [];
  }
};

export const saveGalleryItem = async (item: GalleryItem): Promise<void> => {
  // Payload disederhanakan, biarkan backend mengatur folder tujuan
  const payload = JSON.stringify({
    action: 'save',
    data: JSON.stringify(item)
  });

  const url = getUrl();
  const controller = new AbortController();
  // TIMEOUT 60 DETIK (Upload ke Drive via Script butuh waktu)
  const timeoutId = setTimeout(() => controller.abort(), 60000); 

  try {
    const response = await fetch(url, {
        method: 'POST',
        headers: {
        'Content-Type': 'text/plain;charset=utf-8', 
        },
        body: payload,
        signal: controller.signal
    });
    
    const text = await response.text();
    try {
        const resData = JSON.parse(text);
        if (resData.error) throw new Error(resData.error);
    } catch (e) {
        const lowerText = text.toLowerCase();
        if (lowerText.includes("error") || lowerText.includes("syntaxerror")) {
            throw new Error("Server Error: " + text);
        }
        if (!lowerText.includes("success")) {
            console.warn("Non-JSON response:", text);
        }
    }
  } catch (err: any) {
      if (err.name === 'AbortError') {
          throw new Error("Timeout: Sedang mengupload ke Drive. Cek gallery beberapa saat lagi.");
      }
      throw err;
  } finally {
      clearTimeout(timeoutId);
  }
};

export const deleteGalleryItem = async (id: string): Promise<void> => {
  const url = `${getUrl()}?action=delete&id=${encodeURIComponent(id)}`;

  const controller = new AbortController();
  const timeoutId = setTimeout(() => controller.abort(), 30000); 

  try {
      const response = await fetch(url, {
        method: 'GET',
        signal: controller.signal
      });

      const text = await response.text();
      try {
          const resData = JSON.parse(text);
          if (resData.error) throw new Error(resData.error);
      } catch (e) {
           const lowerText = text.toLowerCase();
           if (!lowerText.includes("success") && !lowerText.includes("berhasil") && !lowerText.includes("deleted")) {
              console.warn("Delete response warning:", text);
           }
      }
  } catch (err: any) {
      if (err.name === 'AbortError') {
          throw new Error("Request Timeout: Server lambat merespon.");
      }
      throw err;
  } finally {
      clearTimeout(timeoutId);
  }
};

export const exportGalleryData = async () => "";
export const importGalleryData = async () => 0;