import React, { useState, useEffect, useRef } from 'react';
import { motion, AnimatePresence } from 'framer-motion';
import { verifyGithubAccess, uploadImageToGithub, publishProjectsJson } from './githubService';

function App() {
  const [projects, setProjects] = useState([]);
  const [projectsLoaded, setProjectsLoaded] = useState(false);
  const [isEditMode, setIsEditMode] = useState(false);
  const [expandedIdx, setExpandedIdx] = useState(null);
  const [viewingImage, setViewingImage] = useState(null); 
  const [cardImgIdxs, setCardImgIdxs] = useState({}); // Tracking active image index per card
  const [hoveredProject, setHoveredProject] = useState(null);
  const [activeEmailMenu, setActiveEmailMenu] = useState(null);
  
  // GitHub Publishing States
  const [isPublishing, setIsPublishing] = useState(false);
  const [publishProgress, setPublishProgress] = useState('');
  const [showGithubModal, setShowGithubModal] = useState(false);
  
  const [githubToken, setGithubToken] = useState(() => localStorage.getItem('port_github_token') || '');
  const [githubOwner, setGithubOwner] = useState(() => localStorage.getItem('port_github_owner') || 'jimmyslimofficial');
  const [githubRepo, setGithubRepo] = useState(() => localStorage.getItem('port_github_repo') || 'portfolio-site');
  const [githubBranch, setGithubBranch] = useState(() => localStorage.getItem('port_github_branch') || 'main');

  const EDIT_PASSCODE = '2148';
  const emailMenuRef = useRef(null);
  const fileInputRef = useRef(null);
  const uploadTargetRef = useRef(null); // Use ref (not state) so the file handler reads it synchronously
  const shareModalRef = useRef(null);

  const shareUrl = typeof window !== 'undefined' ? `${window.location.origin}${import.meta.env.BASE_URL || '/'}` : 'https://example.com';
  const resumePdfUrl = `${import.meta.env.BASE_URL}resume.pdf`;
  const [shareModalOpen, setShareModalOpen] = useState(false);
  const [shareCopyState, setShareCopyState] = useState('idle');
  const [resumePortalCopyState, setResumePortalCopyState] = useState('idle');
  const [hasEnteredProjects, setHasEnteredProjects] = useState(false);
  const carouselTouchStartRef = useRef(null);

  const contactButtonStyles = {
    linkedin: 'border-blue-600/70 text-blue-700 shadow-blue-500/10 hover:border-blue-600 hover:bg-blue-500/[0.04] hover:shadow-lg',
    instagram: 'border-fuchsia-600/70 text-fuchsia-700 shadow-fuchsia-500/10 hover:border-fuchsia-600 hover:bg-fuchsia-500/[0.04] hover:shadow-lg',
    resume: 'border-violet-600/70 text-violet-700 shadow-violet-500/10 hover:border-violet-600 hover:bg-violet-500/[0.04] hover:shadow-lg',
    email: 'border-cyan-700/70 text-cyan-800 shadow-cyan-500/10 hover:border-cyan-700 hover:bg-cyan-500/[0.04] hover:shadow-lg',
    phone: 'border-emerald-700/70 text-emerald-800 shadow-emerald-500/10 hover:border-emerald-700 hover:bg-emerald-500/[0.04] hover:shadow-lg',
    share: 'border-amber-600/70 text-amber-700 shadow-amber-500/10 hover:border-amber-600 hover:bg-amber-500/[0.04] hover:shadow-lg',
  };

  const loadSavedProjects = async () => {
    try {
      const saved = localStorage.getItem('port_projects_v5');
      if (saved) {
        const parsed = JSON.parse(saved);
        if (Array.isArray(parsed) && parsed.length > 0) return parsed;
      }
    } catch (error) {
      console.warn('localStorage projects snapshot unreadable:', error);
    }

    try {
      if ('indexedDB' in window) {
        return await new Promise((resolve) => {
          const request = indexedDB.open('portfolio-site-cache', 1);
          request.onupgradeneeded = () => {
            const db = request.result;
            if (!db.objectStoreNames.contains('snapshots')) {
              db.createObjectStore('snapshots');
            }
          };
          request.onsuccess = () => {
            const db = request.result;
            const tx = db.transaction('snapshots', 'readonly');
            const store = tx.objectStore('snapshots');
            const getReq = store.get('projects');
            getReq.onsuccess = () => {
              const value = getReq.result;
              if (Array.isArray(value) && value.length > 0) resolve(value);
              else resolve(null);
            };
            getReq.onerror = () => resolve(null);
          };
          request.onerror = () => resolve(null);
        });
      }
    } catch (error) {
      console.warn('IndexedDB snapshot unavailable:', error);
    }

    return null;
  };

  const persistProjectsSnapshot = (nextProjects) => {
    const payload = JSON.stringify(nextProjects);

    try {
      localStorage.setItem('port_projects_v5', payload);
      return;
    } catch (error) {
      console.warn('localStorage quota exceeded; attempting IndexedDB fallback.', error);
    }

    try {
      if ('indexedDB' in window) {
        const request = indexedDB.open('portfolio-site-cache', 1);
        request.onupgradeneeded = () => {
          const db = request.result;
          if (!db.objectStoreNames.contains('snapshots')) {
            db.createObjectStore('snapshots');
          }
        };
        request.onsuccess = () => {
          const db = request.result;
          const tx = db.transaction('snapshots', 'readwrite');
          const store = tx.objectStore('snapshots');
          store.put(payload, 'projects');
        };
        request.onerror = () => {
          sessionStorage.setItem('port_projects_v5_backup', payload);
        };
      } else {
        sessionStorage.setItem('port_projects_v5_backup', payload);
      }
    } catch (fallbackError) {
      console.warn('Snapshot fallback failed; last-resort session storage used.', fallbackError);
      sessionStorage.setItem('port_projects_v5_backup', payload);
    }
  };

  // Load projects database
  useEffect(() => {
    const loadProjects = async () => {
      try {
        const saved = await loadSavedProjects();
        if (saved) {
          setProjects(saved);
          setProjectsLoaded(true);
          return;
        }

        const response = await fetch(`${import.meta.env.BASE_URL}projects.json`, { cache: 'no-store' });
        if (!response.ok) throw new Error(`Failed to load projects.json: ${response.status}`);

        const data = await response.json();
        setProjects(Array.isArray(data) ? data : []);
      } catch (error) {
        console.error('Unable to load project data:', error);
        setProjects([]);
      } finally {
        setProjectsLoaded(true);
      }
    };

    loadProjects();
  }, []);

  // Save changes to localStorage for local persistence
  useEffect(() => {
    if (!projectsLoaded) return;
    persistProjectsSnapshot(projects);
  }, [projects, projectsLoaded]);

  useEffect(() => {
    if (!projectsLoaded || projects.length === 0) return;

    const carouselTimer = window.setInterval(() => {
      setCardImgIdxs((previous) => {
        const next = { ...previous };
        projects.forEach((project, index) => {
          const images = project.imgs || [];
          if (images.length > 1 && hoveredProject !== index) {
            next[index] = ((previous[index] || 0) + 1) % images.length;
          }
        });
        return next;
      });
    }, 6000);

    return () => window.clearInterval(carouselTimer);
  }, [projects, projectsLoaded, hoveredProject]);

  useEffect(() => {
    const handleKeyDown = (event) => {
      if (event.key === 'Escape') {
        setActiveEmailMenu(null);
        setShareModalOpen(false);
        setExpandedIdx(null);
        setViewingImage(null);
        setShowGithubModal(false);
      }

      if (expandedIdx !== null && (event.key === 'ArrowLeft' || event.key === 'ArrowRight')) {
        event.preventDefault();
        const imgs = projects[expandedIdx]?.imgs || [];
        if (imgs.length < 2) return;
        const direction = event.key === 'ArrowLeft' ? -1 : 1;
        setCardImgIdxs(prev => {
          const current = prev[expandedIdx] || 0;
          return { ...prev, [expandedIdx]: (current + direction + imgs.length) % imgs.length };
        });
      }
    };

    document.addEventListener('keydown', handleKeyDown);
    return () => document.removeEventListener('keydown', handleKeyDown);
  }, [expandedIdx, projects]);

  useEffect(() => {
    if (!shareModalOpen) return;
    setShareCopyState('idle');

    const focusable = shareModalRef.current?.querySelectorAll(
      'button, [href], input, select, textarea, [tabindex]:not([tabindex="-1"])'
    );
    const first = focusable?.[0];
    const last = focusable?.[focusable.length - 1];

    first?.focus();

    const handleTab = (event) => {
      if (event.key !== 'Tab' || !focusable || focusable.length === 0) return;

      const active = document.activeElement;
      if (event.shiftKey && active === first) {
        event.preventDefault();
        last.focus();
      } else if (!event.shiftKey && active === last) {
        event.preventDefault();
        first.focus();
      }
    };

    document.addEventListener('keydown', handleTab);
    return () => document.removeEventListener('keydown', handleTab);
  }, [shareModalOpen]);

  // Click outside listener for email select menus
  useEffect(() => {
    const handleClickOutside = (event) => {
      if (emailMenuRef.current && !emailMenuRef.current.contains(event.target)) {
        setActiveEmailMenu(null);
      }
    };
    document.addEventListener("mousedown", handleClickOutside);
    return () => document.removeEventListener("mousedown", handleClickOutside);
  }, []);

  const openProjectOverlay = (idx) => {
    setCardImgIdxs(prev => ({ ...prev, [idx]: 0 }));
    setExpandedIdx(idx);
  };

  const moveProjectCarousel = (direction) => {
    if (expandedIdx === null) return;
    const imgs = projects[expandedIdx]?.imgs || [];
    if (imgs.length < 2) return;

    setCardImgIdxs(prev => {
      const current = prev[expandedIdx] || 0;
      const next = (current + direction + imgs.length) % imgs.length;
      return { ...prev, [expandedIdx]: next };
    });
  };

  // Handle updates to specific project fields
  const updateProject = (idx, field, val) => {
    const updatedProjects = [...projects];
    updatedProjects[idx][field] = val;
    setProjects(updatedProjects);
  };

  const addProject = () => {
    setProjects([...projects, { title: "New Project", desc: "Project description here...", imgs: [], tags: ["New Asset"] }]);
  };

  const deleteProject = (idx) => {
    if (window.confirm("Are you sure you want to delete this project?")) {
      setProjects(projects.filter((_, i) => i !== idx));
    }
  };

  const triggerUpload = (idx) => {
    uploadTargetRef.current = idx; // Set synchronously via ref — no async state delay
    fileInputRef.current.click();
  };

  /**
   * Compress an image file via canvas and return a base64 data URL.
   * Caps max dimension at 1400px and quality at 0.82 to stay under localStorage limits.
   */
  const compressImage = (file) => {
    return new Promise((resolve, reject) => {
      const reader = new FileReader();
      reader.onerror = () => reject(new Error('Failed to read file'));
      reader.onload = (e) => {
        const img = new Image();
        img.onerror = () => reject(new Error('Failed to decode image'));
        img.onload = () => {
          const MAX_DIM = 1400;
          let { width, height } = img;
          if (width > MAX_DIM || height > MAX_DIM) {
            if (width > height) { height = Math.round((height / width) * MAX_DIM); width = MAX_DIM; }
            else { width = Math.round((width / height) * MAX_DIM); height = MAX_DIM; }
          }
          const canvas = document.createElement('canvas');
          canvas.width = width;
          canvas.height = height;
          const ctx = canvas.getContext('2d');
          ctx.drawImage(img, 0, 0, width, height);
          resolve(canvas.toDataURL('image/jpeg', 0.82));
        };
        img.src = e.target.result;
      };
      reader.readAsDataURL(file);
    });
  };

  const handleImageUpload = async (e) => {
    const file = e.target.files[0];
    e.target.value = ''; // Reset input immediately so the same file can be re-selected
    const targetIdx = uploadTargetRef.current;
    if (!file || targetIdx === null) return;

    try {
      const compressed = await compressImage(file);
      setProjects(prev => {
        const p = prev.map((proj, i) => {
          if (i !== targetIdx) return proj;
          return { ...proj, imgs: [...(proj.imgs || []), compressed] };
        });
        return p;
      });
    } catch (err) {
      console.error('Image upload failed:', err);
      alert('Could not load that image. Please try a different file.');
    }
  };

  const deleteImage = (projIdx, imgIdx) => {
    const p = [...projects];
    p[projIdx].imgs.splice(imgIdx, 1);
    // Reset active card index if out of bounds
    const activeIdx = cardImgIdxs[projIdx] || 0;
    if (activeIdx >= p[projIdx].imgs.length) {
      setCardImgIdxs(prev => ({ ...prev, [projIdx]: Math.max(0, p[projIdx].imgs.length - 1) }));
    }
    setProjects(p);
  };

  const handleEditToggle = () => {
    if (isEditMode) {
      setIsEditMode(false);
      return;
    }

    const enteredCode = window.prompt('Enter edit passcode:');
    if (enteredCode === null) return;

    if (enteredCode.trim() === EDIT_PASSCODE) {
      setIsEditMode(true);
    } else {
      window.alert('Incorrect passcode');
    }
  };

  const handlePublishToGithub = async () => {
    // Open credentials config modal if credentials are missing
    if (!githubToken || !githubOwner || !githubRepo) {
      setShowGithubModal(true);
      return;
    }

    setIsPublishing(true);
    setPublishProgress('Authenticating with GitHub...');

    try {
      // 1. Validate GitHub Token Write Permissions
      const hasAccess = await verifyGithubAccess(githubToken, githubOwner, githubRepo);
      if (!hasAccess) {
        throw new Error('Access denied. Please check your token validity and repository write permissions.');
      }

      setPublishProgress('Analyzing and packing image assets...');
      const updatedProjects = JSON.parse(JSON.stringify(projects)); // Deep copy projects state

      // 2. Loop through all projects to detect and upload base64 images
      for (let pIdx = 0; pIdx < updatedProjects.length; pIdx++) {
        const project = updatedProjects[pIdx];
        if (!project.imgs) project.imgs = [];

        for (let imgIdx = 0; imgIdx < project.imgs.length; imgIdx++) {
          const imgPath = project.imgs[imgIdx];
          
          // Check if the image is a base64 string (meaning it was newly uploaded in the browser)
          if (imgPath.startsWith('data:image/')) {
            const match = imgPath.match(/data:image\/([a-zA-Z+]+);base64,/);
            const ext = match ? (match[1] === 'jpeg' ? 'jpg' : match[1]) : 'jpg';
            
            const timestamp = Date.now();
            const rand = Math.floor(Math.random() * 10000);
            const cleanTitle = project.title.toLowerCase().replace(/[^a-z0-9]/g, '_').slice(0, 15);
            const filename = `img_${cleanTitle}_${pIdx}_${imgIdx}_${timestamp}_${rand}.${ext}`;
            
            setPublishProgress(`Uploading dynamic asset for "${project.title}" (${imgIdx + 1}/${project.imgs.length})...`);
            
            // Upload base64 image directly to public/images/ on GitHub
            const relativeRepoPath = await uploadImageToGithub(githubToken, githubOwner, githubRepo, imgPath, filename);
            
            // Replace local base64 preview URL with the relative repository path
            project.imgs[imgIdx] = relativeRepoPath;
          }
        }
      }

      // 3. Save modified projects database back to public/projects.json on GitHub
      setPublishProgress('Publishing catalog metadata to repository...');
      await publishProjectsJson(githubToken, githubOwner, githubRepo, updatedProjects);

      // Save credentials in local storage for future edit sessions
      localStorage.setItem('port_github_token', githubToken);
      localStorage.setItem('port_github_owner', githubOwner);
      localStorage.setItem('port_github_repo', githubRepo);
      localStorage.setItem('port_github_branch', githubBranch);

      // Update state and cache
      setProjects(updatedProjects);
      setPublishProgress('Publication Successful! Deploying changes on Vercel...');
      
      setTimeout(() => {
        setIsPublishing(false);
        setIsEditMode(false);
      }, 2500);

    } catch (err) {
      console.error(err);
      window.alert(`Publication Failed: ${err.message}`);
      setIsPublishing(false);
    }
  };

  const handleSaveGithubSettings = (e) => {
    e.preventDefault();
    localStorage.setItem('port_github_token', githubToken);
    localStorage.setItem('port_github_owner', githubOwner);
    localStorage.setItem('port_github_repo', githubRepo);
    localStorage.setItem('port_github_branch', githubBranch);
    setShowGithubModal(false);
    // Proceed with publishing flow immediately after saving settings
    setTimeout(() => {
      handlePublishToGithub();
    }, 100);
  };

  // Local JSON File export fallback
  const exportData = () => {
    const dataStr = JSON.stringify(projects, null, 2);
    const dataUri = 'data:application/json;charset=utf-8,'+ encodeURIComponent(dataStr);
    const exportFileDefaultName = 'projects.json';
    const linkElement = document.createElement('a');
    linkElement.setAttribute('href', dataUri);
    linkElement.setAttribute('download', exportFileDefaultName);
    linkElement.click();
  };

  // Local JSON File import fallback
  const importData = (e) => {
    const file = e.target.files[0];
    if (!file) return;

    const reader = new FileReader();
    reader.onload = (event) => {
      try {
        const parsed = JSON.parse(event.target.result);
        setProjects(Array.isArray(parsed) ? parsed : []);
        setProjectsLoaded(true);
      } catch (error) {
        console.error('Invalid project JSON:', error);
        window.alert('That file is not valid project data.');
      }
    };
    reader.readAsText(file);
    e.target.value = '';
  };

  const [sectionMode, setSectionMode] = useState('projects');

  useEffect(() => {
    const updateSectionMode = () => {
      const projectsSection = document.getElementById('projects');
      if (!projectsSection) return;
      const scrollY = window.scrollY;
      setHasEnteredProjects(scrollY > 16);
      if (scrollY <= 16) {
        setSectionMode('projects');
        return;
      }
      const rect = projectsSection.getBoundingClientRect().top;
      setSectionMode(rect <= window.innerHeight * 0.35 ? 'contact' : 'projects');
    };

    updateSectionMode();
    window.addEventListener('scroll', updateSectionMode, { passive: true });
    return () => window.removeEventListener('scroll', updateSectionMode);
  }, []);

  useEffect(() => {
    if (hasEnteredProjects || expandedIdx !== null) return;

    const preventScroll = (event) => event.preventDefault();
    const preventScrollKeys = (event) => {
      if (!['ArrowDown', 'ArrowUp', 'PageDown', 'PageUp', 'Home', 'End', ' '].includes(event.key)) return;
      if (event.target.closest('button, a, input, textarea, select, [contenteditable="true"]')) return;
      event.preventDefault();
    };

    window.addEventListener('wheel', preventScroll, { passive: false });
    window.addEventListener('touchmove', preventScroll, { passive: false });
    window.addEventListener('keydown', preventScrollKeys);
    return () => {
      window.removeEventListener('wheel', preventScroll);
      window.removeEventListener('touchmove', preventScroll);
      window.removeEventListener('keydown', preventScrollKeys);
    };
  }, [hasEnteredProjects, expandedIdx]);

  const scrollToNavigationTarget = () => {
    if (sectionMode === 'projects') {
      setHasEnteredProjects(true);
      document.getElementById('projects')?.scrollIntoView({ behavior: 'smooth', block: 'start' });
    } else {
      window.scrollTo({ top: 0, behavior: 'smooth' });
    }
  };

  const copyResumePortalLink = async () => {
    const portalUrl = 'https://resume-pink-three.vercel.app/';
    try {
      if (navigator.clipboard?.writeText) {
        await navigator.clipboard.writeText(portalUrl);
      } else {
        const input = document.createElement('textarea');
        input.value = portalUrl;
        input.style.position = 'fixed';
        input.style.opacity = '0';
        document.body.appendChild(input);
        input.select();
        const copied = document.execCommand('copy');
        input.remove();
        if (!copied) throw new Error('Clipboard copy was denied');
      }
      setResumePortalCopyState('copied');
    } catch (error) {
      setResumePortalCopyState('error');
    }
    window.setTimeout(() => setResumePortalCopyState('idle'), 2200);
  };

  useEffect(() => {
    if (expandedIdx === null) return;

    const previousOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';

    return () => {
      document.body.style.overflow = previousOverflow;
    };
  }, [expandedIdx]);

  return (
    <div className="nothing-shell min-h-screen relative overflow-x-hidden bg-[#efefec] text-[#171717]">
      {/* Fixed administration control */}
      <div className="fixed top-4 right-4 z-50 flex gap-2">
        <button 
          onClick={handleEditToggle} 
          className={`px-3.5 py-2 rounded-full text-[11px] font-semibold shadow-md border transition-all hover:scale-[1.03] active:scale-95 text-white ${isEditMode ? 'bg-red-600/90 hover:bg-red-500 border-red-400/40' : 'bg-neutral-900/80 hover:bg-neutral-800 border-white/10'}`}
        >
          {isEditMode ? 'Exit Edit' : 'Edit Mode'}
        </button>
      </div>

      <section className="min-h-[780px] h-[100svh] flex flex-col justify-center items-center text-center px-5 py-24 md:px-10 relative z-10 overflow-hidden" ref={emailMenuRef}>
        <div className="absolute left-1/2 top-1/2 h-[28rem] w-[28rem] -translate-x-1/2 -translate-y-[58%] rounded-full border border-white/10 opacity-40 md:h-[38rem] md:w-[38rem]" />
        <div className="absolute left-1/2 top-1/2 h-[20rem] w-[20rem] -translate-x-1/2 -translate-y-[58%] rounded-full border border-white/5 opacity-30 md:h-[28rem] md:w-[28rem]" />

        <motion.div
          initial={{ opacity: 0, y: 24 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.8, ease: [0.22, 1, 0.36, 1] }}
          className="relative max-w-6xl mx-auto"
        >
          <p className="mb-5 text-[10px] uppercase tracking-[0.38em] opacity-55">Concept to reality</p>
          <h1 className="text-[clamp(3rem,7.2vw,7.25rem)] leading-[0.82] uppercase tracking-[-0.055em] mb-7">
            Qua'Tarious<br className="sm:hidden" /> <span className="whitespace-nowrap">A. Bowman</span>
          </h1>
          <p className="text-lg md:text-2xl font-light mb-2 tracking-wide text-[#3f4640]">
            B.S. Mechanical Engineering Student
          </p>
          <p className="mt-5 text-sm font-semibold tracking-[0.14em] text-red-500">Send me.</p>
        </motion.div>

        <motion.div 
          initial={{ opacity: 0, y: 18 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.8, delay: 0.35, ease: [0.22, 1, 0.36, 1] }}
          id="hero-contact-grid"
          className="relative mt-10 grid w-full max-w-3xl grid-cols-1 gap-2.5 sm:grid-cols-2 md:grid-cols-3 text-sm"
        >
          <a 
            href="https://www.linkedin.com/in/jimmyslimofficial" 
            target="_blank" 
            rel="noreferrer" 
            aria-label="Visit my LinkedIn profile"
            className={`flex items-center gap-2 px-5 py-2.5 rounded-full border backdrop-blur-md transition-all duration-300 hover:-translate-y-0.5 hover:shadow-lg ${contactButtonStyles.linkedin}`}
          >
            <svg className="w-4 h-4 fill-current" viewBox="0 0 24 24">
              <path d="M19 0h-14c-2.761 0-5 2.239-5 5v14c0 2.761 2.239 5 5 5h14c2.762 0 5-2.239 5-5v-14c0-2.761-2.238-5-5-5zm-11 19h-3v-11h3v11zm-1.5-12.268c-.966 0-1.75-.79-1.75-1.764s.784-1.764 1.75-1.764 1.75.79 1.75 1.764-.783 1.764-1.75 1.764zm13.5 12.268h-3v-5.604c0-3.368-4-3.113-4 0v5.604h-3v-11h3v1.765c1.396-2.586 7-2.777 7 2.476v6.759z"/>
            </svg>
            LinkedIn
          </a>

          <a 
            href="https://www.instagram.com/jimmyslimofficial" 
            target="_blank" 
            rel="noreferrer" 
            aria-label="Visit my Instagram profile"
            className={`flex items-center gap-2 px-5 py-2.5 rounded-full border backdrop-blur-md transition-all duration-300 hover:-translate-y-0.5 hover:shadow-lg ${contactButtonStyles.instagram}`}
          >
            <svg className="w-4 h-4 fill-current" viewBox="0 0 24 24">
              <path d="M12 2.163c3.204 0 3.584.012 4.85.07 3.252.148 4.514 1.41 4.662 4.662.058 1.266.07 1.646.07 4.85s-.012 3.584-.07 4.85c-.148 3.252-1.41 4.514-4.662 4.662-1.266.058-1.646.07-4.85.07s-3.584-.012-4.85-.07c-3.252-.148-4.514-1.41-4.662-4.662-.058-1.266-.07-1.646-.07-4.85s.012-3.584.07-4.85c.148-3.252 1.41-4.514 4.662-4.662 1.266-.058 1.646-.07 4.85-.07m0-2.163c-3.259 0-3.667.014-4.947.072-4.358.2-6.78 2.618-6.98 6.98-.059 1.281-.073 1.689-.073 4.948 0 3.259.014 3.668.072 4.948.2 4.358 2.618 6.78 6.98 6.98 1.281.058 1.689.072 4.948.072 3.259 0 3.668-.014 4.948-.072 4.354-.2 6.782-2.618 6.979-6.98.059-1.28.073-1.689.073-4.948 0-3.259-.014-3.667-.072-4.947-.196-4.354-2.617-6.78-6.979-6.98-1.281-.059-1.69-.073-4.949-.073zm0 5.838c-3.403 0-6.162 2.759-6.162 6.162s2.759 6.163 6.162 6.163 6.162-2.759 6.162-6.163c0-3.403-2.759-6.162-6.162-6.162zm0 10.162c-2.209 0-4-1.79-4-4 0-2.209 1.791-4 4-4s4 1.791 4 4c0 2.21-1.791 4-4 4zm6.406-11.845c-.796 0-1.441.645-1.441 1.44s.645 1.44 1.441 1.44c.795 0 1.439-.645 1.439-1.44s-.644-1.44-1.439-1.44z"/>
            </svg>
            Instagram
          </a>

          <a 
            href={resumePdfUrl}
            target="_blank" 
            rel="noreferrer"
            aria-label="Open my resume PDF"
            className={`flex items-center gap-2 px-5 py-2.5 rounded-full border backdrop-blur-md transition-all duration-300 hover:-translate-y-0.5 hover:shadow-lg ${contactButtonStyles.resume}`}
          >
            <svg className="w-4 h-4 fill-current" viewBox="0 0 24 24">
              <path d="M14 2H6c-1.1 0-1.99.9-1.99 2L4 20c0 1.1.89 2 1.99 2H18c1.1 0 2-.9 2-2V8l-6-6zm2 16H8v-2h8v2zm0-4H8v-2h8v2zm-3-5V3.5L18.5 9H13z"/>
            </svg>
            Resume PDF
          </a>

          <button
            type="button"
            onClick={copyResumePortalLink}
            aria-label="Copy my live resume portal link"
            className={`flex items-center gap-2 px-5 py-2.5 rounded-full border backdrop-blur-md transition-all duration-300 hover:-translate-y-0.5 hover:shadow-lg ${contactButtonStyles.resume}`}
          >
            <svg className="w-4 h-4 fill-current" viewBox="0 0 24 24" aria-hidden="true">
              <path d="M12 2C6.48 2 2 6.48 2 12s4.48 10 10 10 10-4.48 10-10S17.52 2 12 2zm-1 17.93c-3.95-.49-7-3.85-7-7.93 0-1.17.25-2.28.7-3.29L9 12v1c0 1.1.9 2 2 2v1.93zm6.9-2.53c-.26-.81-1-1.4-1.9-1.4h-1v-3c0-.55-.45-1-1-1H8V8h2c.55 0 1-.45 1-1V5h2c1.1 0 2-.9 2-2v-.4c2.89 1.36 5 4.2 5 7.4 0 2.08-.8 3.97-2.1 5.4z"/>
            </svg>
            {resumePortalCopyState === 'copied' ? 'Link Copied!' : resumePortalCopyState === 'error' ? 'Copy Failed' : 'Resume Portal'}
          </button>

          {['bbqsepnu48@gmail.com', 'zvc8fd@virginia.edu'].map((email) => (
            <div key={email} className="relative">
              <button 
                aria-label={`Email ${email}`}
                onClick={(e) => { e.stopPropagation(); setActiveEmailMenu(activeEmailMenu === email ? null : email); }}
                className={`flex items-center gap-2 px-5 py-2.5 rounded-full border backdrop-blur-md transition-all duration-300 hover:-translate-y-0.5 hover:shadow-lg ${contactButtonStyles.email}`}
              >
                <svg className="w-4 h-4 fill-current" viewBox="0 0 24 24">
                  <path d="M20 4H4c-1.1 0-1.99.9-1.99 2L2 18c0 1.1.9 2 1.99 2H18c1.1 0 2-.9 2-2V6c0-1.1-.9-2-2-2zm0 4l-8 5-8-5V6l8 5 8-5v2z"/>
                </svg>
                {email}
              </button>
              
              <AnimatePresence>
                {activeEmailMenu === email && (
                  <motion.div 
                    initial={{ opacity: 0, y: 10 }}
                    animate={{ opacity: 1, y: 0 }}
                    exit={{ opacity: 0, y: 10 }}
                    className="absolute bottom-full left-1/2 -translate-x-1/2 mb-3 bg-[#f7f7f4] border border-black/10 text-[#171717] shadow-[0_18px_50px_rgba(23,23,23,0.14)] rounded-xl z-50 flex flex-col text-xs overflow-hidden min-w-[140px]"
                  >
                    <a href={`https://mail.google.com/mail/?view=cm&fs=1&to=${email}`} target="_blank" rel="noreferrer" className="px-4 py-3 hover:bg-black/[0.05] transition-colors border-b border-black/10 text-center font-medium">Open in Gmail</a>
                    <a href={`https://outlook.live.com/owa/?path=/mail/action/compose&to=${email}`} target="_blank" rel="noreferrer" className="px-4 py-3 hover:bg-black/[0.05] transition-colors text-center font-medium">Open in Outlook</a>
                  </motion.div>
                )}
              </AnimatePresence>
            </div>
          ))}

          <div className={`flex items-center justify-center gap-2 px-5 py-2.5 rounded-full border backdrop-blur-md transition-all ${contactButtonStyles.phone}`}>
            <svg className="w-4 h-4 fill-current" viewBox="0 0 24 24">
              <path d="M6.62 10.79c1.44 2.82 3.76 5.14 6.59 6.59l2.2-2.2c.27-.27.67-.36 1.02-.24 1.12.37 2.33.57 3.57.57.55 0 1 .45 1 1V20c0 .55-.45 1-1 1-9.39 0-17-7.61-17-17 0-.55.45-1 1-1h3.5c.55 0 1 .45 1 1 0 1.25.2 2.45.57 3.57.11.35.03.74-.25 1.02l-2.2 2.2z"/>
            </svg>
            (757) 581-5684
          </div>
        </motion.div>
      </section>

      <main id="projects" className="relative z-10 mx-auto min-h-screen max-w-7xl px-5 py-24 md:px-10 md:py-32">
        <div className="mb-10 flex items-end justify-between border-b border-black/10 pb-7">
          <div>
            <p className="mb-3 text-[10px] uppercase tracking-[0.32em] text-black/45">Selected work</p>
            <h2 className="text-4xl font-semibold tracking-[-0.05em] md:text-6xl">Projects</h2>
          </div>
          <p className="hidden text-xs uppercase tracking-[0.18em] text-black/40 md:block">Engineering &amp; fabrication</p>
        </div>

        {isEditMode && (
          <div className="mb-6 flex flex-wrap gap-2">
            <button type="button" onClick={addProject} className="rounded-full bg-emerald-600 px-4 py-2 text-xs font-semibold text-white">+ Add project</button>
            <button type="button" onClick={handlePublishToGithub} className="rounded-full bg-sky-600 px-4 py-2 text-xs font-semibold text-white">Publish to GitHub</button>
            <button type="button" onClick={exportData} className="rounded-full bg-orange-500 px-4 py-2 text-xs font-semibold text-white">Export JSON</button>
            <label className="cursor-pointer rounded-full bg-violet-600 px-4 py-2 text-xs font-semibold text-white">
              Import JSON
              <input type="file" onChange={importData} className="hidden" accept=".json" />
            </label>
          </div>
        )}

        {projects.length === 0 ? (
          <div className="rounded-[1.25rem] border border-dashed border-black/15 py-24 text-center text-sm text-black/45">No project records loaded.</div>
        ) : (
          <div className="grid grid-cols-1 gap-5 md:grid-cols-2 xl:grid-cols-3">
            {projects.map((project, index) => {
              const imgs = project.imgs || [];
              const activeIdx = cardImgIdxs[index] || 0;

              return (
                <motion.article
                  key={`${project.title}-${index}`}
                  initial={{ opacity: 0, y: 18 }}
                  whileInView={{ opacity: 1, y: 0 }}
                  viewport={{ once: true, amount: 0.15 }}
                  onMouseEnter={() => setHoveredProject(index)}
                  onMouseLeave={() => setHoveredProject(null)}
                  className="group relative min-h-[31rem] overflow-hidden rounded-[1.25rem] border border-black/10 bg-white/55 p-5 backdrop-blur-md transition-all duration-300 hover:-translate-y-1 hover:border-black/20 hover:shadow-[0_18px_50px_rgba(23,23,23,0.08)]"
                >
                  {isEditMode && (
                    <button type="button" onClick={() => deleteProject(index)} className="absolute right-3 top-3 z-20 rounded-full bg-red-600 px-2 py-1 text-[10px] font-semibold text-white">Remove</button>
                  )}

                  <button
                    type="button"
                    onClick={() => openProjectOverlay(index)}
                    className="block w-full text-left"
                    aria-label={`Open ${project.title}`}
                  >
                    <div className="relative mb-5 h-60 overflow-hidden rounded-[1rem] border border-black/10 bg-[#deded8]">
                      {imgs.length > 0 ? (
                        <AnimatePresence mode="wait" initial={false}>
                          <motion.img
                            key={imgs[activeIdx % imgs.length]}
                            src={imgs[activeIdx % imgs.length]}
                            alt={`${project.title} project`}
                            initial={{ opacity: 0 }}
                            animate={{ opacity: 1 }}
                            exit={{ opacity: 0, transition: { duration: 0.18 } }}
                            transition={{ duration: 0.18, ease: 'easeOut' }}
                            loading="lazy"
                            className="absolute inset-0 h-full w-full object-cover"
                          />
                        </AnimatePresence>
                      ) : (
                        <div className="flex h-full items-center justify-center text-xs uppercase tracking-[0.18em] text-black/35">No visual assets</div>
                      )}
                      {imgs.length > 1 && (
                        <div className="absolute bottom-3 left-1/2 flex -translate-x-1/2 items-center gap-1.5 rounded-full border border-white/40 bg-black/35 px-2.5 py-2 backdrop-blur-md">
                          {imgs.map((_, imageIndex) => (
                            <span key={imageIndex} className={`h-1.5 rounded-full transition-all duration-500 ${imageIndex === activeIdx % imgs.length ? 'w-5 bg-white' : 'w-1.5 bg-white/55'}`} />
                          ))}
                        </div>
                      )}
                    </div>

                    <div className="mb-4 flex items-start justify-between gap-4">
                      <div>
                        <p className="mb-2 text-[9px] uppercase tracking-[0.22em] text-black/40">Project {(index + 1).toString().padStart(2, '0')}</p>
                        <h3 className="text-2xl font-semibold tracking-[-0.035em]">{project.title}</h3>
                      </div>
                      <span className="mt-1 flex h-9 w-9 shrink-0 items-center justify-center rounded-full border border-black/10 text-lg transition-transform duration-300 group-hover:rotate-[-45deg]">↗</span>
                    </div>

                    <p className="line-clamp-3 text-sm leading-[1.65] text-black/55">{project.desc}</p>

                    {project.tags?.length > 0 && (
                      <div className="mt-5 flex flex-wrap gap-2">
                        {project.tags.slice(0, 4).map((tag, tagIndex) => (
                          <span key={`${tag}-${tagIndex}`} className="rounded-full border border-black/10 bg-black/[0.025] px-2.5 py-1 text-[9px] uppercase tracking-[0.12em] text-black/55">{tag}</span>
                        ))}
                      </div>
                    )}
                  </button>
                </motion.article>
              );
            })}
          </div>
        )}
      </main>

      <AnimatePresence>
        {shareModalOpen && (
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 backdrop-blur-sm px-4"
            onClick={() => setShareModalOpen(false)}
          >
            <motion.div
              ref={shareModalRef}
              initial={{ opacity: 0, y: 16, scale: 0.96 }}
              animate={{ opacity: 1, y: 0, scale: 1 }}
              exit={{ opacity: 0, y: 16, scale: 0.96 }}
              transition={{ duration: 0.2 }}
              className="relative w-full max-w-md rounded-2xl border border-amber-400/40 bg-slate-950/95 p-6 text-slate-100 shadow-2xl shadow-amber-500/20"
              onClick={(event) => event.stopPropagation()}
              role="dialog"
              aria-modal="true"
              aria-labelledby="share-title"
            >
              <button
                type="button"
                aria-label="Close share dialog"
                onClick={() => setShareModalOpen(false)}
                className="absolute right-4 top-4 rounded-full border border-white/10 bg-white/5 px-2 py-1 text-xs text-slate-300 transition hover:bg-white/10"
              >
                ✕
              </button>

              <div className="mb-4 flex items-center gap-3">
                <div className="flex h-10 w-10 items-center justify-center rounded-full bg-amber-500/15 text-xl text-amber-400">🔗</div>
                <div>
                  <p className="text-xs uppercase tracking-[0.22em] text-amber-300">Share</p>
                  <h3 id="share-title" className="text-xl font-semibold">Portfolio Link</h3>
                </div>
              </div>

              <p className="mb-4 text-sm text-slate-300">
                Send this to colleagues, recruiters, or friends and check back for updates.
              </p>

              <div className="mb-4 rounded-xl border border-white/10 bg-white/5 p-3 text-sm text-slate-200 break-all">
                {shareUrl}
              </div>

              <div className="flex gap-3">
                <button
                  type="button"
                  onClick={async () => {
                    try {
                      await navigator.clipboard.writeText(shareUrl);
                      setShareCopyState('success');
                      setTimeout(() => {
                        setShareCopyState('idle');
                        setShareModalOpen(false);
                      }, 1200);
                    } catch (error) {
                      setShareCopyState('error');
                      setTimeout(() => setShareCopyState('idle'), 2000);
                    }
                  }}
                  className="flex-1 rounded-full bg-amber-400 px-4 py-2.5 text-sm font-semibold text-slate-950 transition hover:bg-amber-300"
                >
                  {shareCopyState === 'success' ? 'Copied!' : shareCopyState === 'error' ? 'Try Again' : 'Copy Link'}
                </button>
                <button
                  type="button"
                  onClick={() => setShareModalOpen(false)}
                  className="rounded-full border border-white/10 bg-white/5 px-4 py-2.5 text-sm text-slate-200 transition hover:bg-white/10"
                >
                  Close
                </button>
              </div>

              {shareCopyState === 'error' && (
                <p className="mt-3 text-xs text-rose-300">Copy failed — select and copy the URL above manually.</p>
              )}
            </motion.div>
          </motion.div>
        )}
      </AnimatePresence>

      {/* PUBLISHING PROGRESS LOADER OVERLAY */}
      {isPublishing && (
        <div className="fixed inset-0 z-[110] bg-black/90 backdrop-blur-xl flex flex-col items-center justify-center text-white">
          <div className="w-16 h-16 border-4 border-t-sky-500 border-r-transparent border-white/15 rounded-full animate-spin mb-6" />
          <h3 className="text-xl font-bold font-mono tracking-tight mb-2">Publishing to GitHub</h3>
          <p className="text-sm font-mono opacity-60 max-w-sm text-center px-4">{publishProgress}</p>
        </div>
      )}

      {/* Hidden file input for uploads */}
      <input 
        type="file" 
        ref={fileInputRef} 
        className="hidden" 
        onChange={handleImageUpload} 
        accept="image/*" 
      />

      {/* Floating Share Button */}
      <button
        type="button"
        aria-label="Share my portfolio"
        onClick={() => setShareModalOpen(true)}
        className="fixed bottom-5 right-5 z-40 flex h-14 items-center gap-2 rounded-full border border-amber-300/70 bg-amber-400 px-4 text-sm font-bold text-slate-950 shadow-[0_12px_35px_rgba(251,191,36,0.38)] transition-all duration-300 hover:-translate-y-1 hover:bg-amber-300 active:translate-y-0 sm:h-12"
      >
        <span className="text-xl">🔗</span>
        <span className="hidden sm:inline">Share</span>
      </button>

      <AnimatePresence>
        {expandedIdx !== null && (
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            className="fixed inset-0 z-[80] flex items-center justify-center bg-black/10 px-4 py-[max(1rem,env(safe-area-inset-top))] backdrop-blur-[2px]"
            onClick={() => setExpandedIdx(null)}
          >
            <div
              className="project-window project-overlay-dots relative isolate mx-auto flex h-[94svh] w-[min(96vw,1180px)] flex-col overflow-hidden rounded-[1.5rem] border border-black/15 bg-[#efefec]/95 px-5 pb-5 pt-14 text-[#171717] shadow-[0_30px_100px_rgba(23,23,23,0.28)] backdrop-blur-xl md:h-[92svh] md:px-8 md:pb-7 md:pt-16"
              onClick={(event) => event.stopPropagation()}
            >
              <button type="button" onClick={() => setExpandedIdx(null)} aria-label="Close project" className="absolute right-4 top-4 z-[100] rounded-full border border-black/10 bg-white/90 px-4 py-2 text-xs font-semibold shadow-sm md:right-5 md:top-5"
              >Close <span className="ml-1 opacity-45">ESC</span></button>

              <header className="flex shrink-0 items-end justify-between border-b border-black/10 pb-5">
                <div>
                  <p className="mb-2 text-[10px] uppercase tracking-[0.32em] text-black/45">Project study · {(expandedIdx + 1).toString().padStart(2, '0')}</p>
                  <h2 className="text-3xl font-semibold tracking-[-0.045em] md:text-5xl">{projects[expandedIdx]?.title}</h2>
                </div>
              </header>

              <div
                className="project-carousel-stage relative min-h-0 flex-1 cursor-default overflow-hidden"
                onTouchStart={(event) => {
                  carouselTouchStartRef.current = event.touches[0].clientX;
                }}
                onTouchEnd={(event) => {
                  if (carouselTouchStartRef.current === null) return;
                  const deltaX = event.changedTouches[0].clientX - carouselTouchStartRef.current;
                  if (Math.abs(deltaX) > 40) moveProjectCarousel(deltaX < 0 ? 1 : -1);
                  carouselTouchStartRef.current = null;
                }}
              >
                <AnimatePresence initial={false} mode="popLayout">
                  {(projects[expandedIdx]?.imgs || []).slice(cardImgIdxs[expandedIdx] || 0, (cardImgIdxs[expandedIdx] || 0) + 1).map((img, imgIdx) => (
                    <motion.div
                      key={`${img}-${imgIdx}`}
                      initial={{ opacity: 0, x: 18, scale: 0.985 }}
                      animate={{ opacity: 1, x: 0, scale: 1 }}
                      exit={{ opacity: 0, x: -18, scale: 0.985 }}
                      transition={{ duration: 0.18, ease: 'easeOut' }}
                      className="absolute left-1/2 top-1/2 h-[82%] w-[82%] -translate-x-1/2 -translate-y-1/2 overflow-hidden rounded-[1.25rem] border border-black/10 bg-[#d9d9d4] shadow-[0_24px_70px_rgba(23,23,23,0.16)] md:h-[78%] md:w-[78%]"
                    >
                      <img src={img} alt={`${projects[expandedIdx].title} project image`} className="h-full w-full object-cover" loading="lazy" />
                    </motion.div>
                  ))}
                </AnimatePresence>

                {projects[expandedIdx]?.imgs?.length > 1 && (
                  <>
                    <button
                      type="button"
                      onClick={() => moveProjectCarousel(-1)}
                      aria-label="Previous image"
                      className="absolute left-3 top-1/2 z-40 flex h-11 w-11 -translate-y-1/2 items-center justify-center rounded-full border border-black/10 bg-white/90 text-xl shadow-lg transition hover:scale-105 md:left-5"
                    >
                      ←
                    </button>
                    <button
                      type="button"
                      onClick={() => moveProjectCarousel(1)}
                      aria-label="Next image"
                      className="absolute right-3 top-1/2 z-40 flex h-11 w-11 -translate-y-1/2 items-center justify-center rounded-full border border-black/10 bg-white/90 text-xl shadow-lg transition hover:scale-105 md:right-5"
                    >
                      →
                    </button>
                    <div className="absolute bottom-3 left-1/2 z-40 flex -translate-x-1/2 items-center gap-2 rounded-full border border-black/10 bg-white/90 px-3 py-2 shadow-sm">
                      {projects[expandedIdx].imgs.map((_, imgIdx) => (
                        <button
                          key={imgIdx}
                          type="button"
                          aria-label={`View image ${imgIdx + 1}`}
                          onClick={() => setCardImgIdxs(prev => ({ ...prev, [expandedIdx]: imgIdx }))
                          }
                          className={`h-2 rounded-full transition-all ${imgIdx === (cardImgIdxs[expandedIdx] || 0) ? 'w-6 bg-red-500' : 'w-2 bg-black/20'}`}
                        />
                      ))}
                    </div>
                  </>
                )}
              </div>

              <div className="project-text-scroll grid min-h-0 max-h-[30%] shrink-0 gap-4 overflow-y-auto overscroll-contain border-t border-black/10 pt-4 md:grid-cols-[minmax(0,0.65fr)_minmax(0,1.35fr)] md:pt-5">
                <p className="text-[10px] uppercase tracking-[0.28em] text-black/45">Project profile</p>
                <p className="max-w-3xl whitespace-pre-wrap text-sm leading-[1.75] text-black/70 md:text-base">{projects[expandedIdx]?.desc}</p>
              </div>
            </div>
          </motion.div>
        )}
      </AnimatePresence>

      <motion.button
        type="button"
        aria-label={sectionMode === 'projects' ? 'Scroll to projects' : 'Return to top'}
        onClick={scrollToNavigationTarget}
        initial={false}
        animate={sectionMode === 'projects'
          ? { left: '50%', top: 'auto', bottom: 8, x: '-50%', y: 0 }
          : { left: '50%', top: 8, bottom: 'auto', x: '-50%', y: 0 }}
        transition={{ type: 'spring', stiffness: 220, damping: 24 }}
        className="section-nav-button fixed z-[60] flex flex-col items-center justify-center gap-0.5 px-4 py-1 text-sm font-semibold tracking-[0.12em] text-[#171717]"
      >
        <span>{sectionMode === 'projects' ? 'Projects' : 'Contact'}</span>
        <svg aria-hidden="true" viewBox="0 0 16 9" className={`h-2.5 w-4 fill-none stroke-current stroke-[2] ${sectionMode === 'projects' ? 'translate-y-0' : 'rotate-180'}`}>
          <path d="m1 1 7 7 7-7" strokeLinecap="round" strokeLinejoin="round" />
        </svg>
      </motion.button>
    </div>
  );
}

export default App;