import { useState, useEffect, useRef } from 'react';
import { apiClient } from '../api/client';

function loadPersisted(storageKey, initialJobs) {
  if (!storageKey) return initialJobs;
  try {
    const saved = sessionStorage.getItem(storageKey);
    return saved ? JSON.parse(saved) : initialJobs;
  } catch {
    return initialJobs;
  }
}

export function useJobPolling(initialJobs = [], endpointFn, storageKey) {
  const [jobs, setJobs] = useState(() => loadPersisted(storageKey, initialJobs));
  const [isPolling, setIsPolling] = useState(() => {
    const restored = loadPersisted(storageKey, initialJobs);
    return restored.length > 0 && !restored.every(
      (job) => job.status === 'COMPLETED' || job.status === 'DEAD_LETTERED'
    );
  });
  const pollingRef = useRef(null);

  useEffect(() => {
    if (!storageKey) return;
    if (jobs.length > 0) {
      sessionStorage.setItem(storageKey, JSON.stringify(jobs));
    } else {
      sessionStorage.removeItem(storageKey);
    }
  }, [jobs, storageKey]);

  const startPolling = (newJobs) => {
    setJobs(newJobs);
    setIsPolling(true);
  };

  const stopPolling = () => {
    setIsPolling(false);
    if (pollingRef.current) {
      clearTimeout(pollingRef.current);
    }
  };

  useEffect(() => {
    if (!isPolling || jobs.length === 0) return;

    // Check if all jobs are in a terminal state
    const allTerminal = jobs.every(
      (job) => job.status === 'COMPLETED' || job.status === 'DEAD_LETTERED'
    );

    if (allTerminal) {
      stopPolling();
      return;
    }

    const poll = async () => {
      try {
        const updatedJobs = await Promise.all(
          jobs.map(async (job) => {
            if (job.status === 'COMPLETED' || job.status === 'DEAD_LETTERED') {
              return job; // Skip polling for terminal jobs
            }
            try {
              const res = await endpointFn(job.id);
              return res.job; // Assuming the endpoint returns { success: true, job: { ... } }
            } catch (error) {
              console.error(`Error polling job ${job.id}:`, error);
              return job; // Return old state on error to retry next tick
            }
          })
        );
        
        setJobs(updatedJobs);
      } catch (error) {
        console.error('Polling error:', error);
      } finally {
        pollingRef.current = setTimeout(() => {
          if (isPolling) {
            setJobs((prev) => [...prev]); // Trigger effect again
          }
        }, 3000);
      }
    };

    pollingRef.current = setTimeout(poll, 3000);

    return () => {
      if (pollingRef.current) {
        clearTimeout(pollingRef.current);
      }
    };
  }, [jobs, isPolling, endpointFn]);

  return { jobs, isPolling, startPolling, stopPolling, setJobs };
}
