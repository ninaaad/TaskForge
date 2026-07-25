import React, { useState, useEffect, useRef } from 'react';
import ReactQuill, { Quill } from 'react-quill-new';
import 'react-quill-new/dist/quill.snow.css';

// Quill's built-in image format only allows http/https/data URLs and silently rewrites
// anything else to a blank placeholder. The editor displays inline images via a local
// blob: preview URL (cid: isn't a scheme a browser can ever fetch/render on its own —
// it only resolves inside an assembled email), so both schemes need to be allowed here;
// the blob: URL gets swapped for the real cid: reference right before submit.
const QuillImage = Quill.import('formats/image');
class InlineImageFormat extends QuillImage {
  static sanitize(url) {
    if (typeof url === 'string' && (url.startsWith('cid:') || url.startsWith('blob:'))) return url;
    return super.sanitize(url);
  }
}
Quill.register(InlineImageFormat, true);
import { apiClient } from '../api/client';
import { useJobPolling } from '../hooks/useJobPolling';
import StatCard from '../components/StatCard';
import ProgressBar from '../components/ProgressBar';
import StatusBadge from '../components/StatusBadge';
import { motion, AnimatePresence } from 'framer-motion';
import { SESSION_KEYS } from '../utils/sessionState';

const CAMPAIGN_META_KEY = `${SESSION_KEYS.notification}_meta`;

export default function NotificationTab() {
  const [name, setName] = useState('');
  const [recipientsText, setRecipientsText] = useState('');
  const [recipientsFile, setRecipientsFile] = useState(null);
  const [subject, setSubject] = useState('');
  const [body, setBody] = useState('');
  const [attachments, setAttachments] = useState([]);
  const [error, setError] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [campaignMeta, setCampaignMeta] = useState(() => {
    try {
      const saved = sessionStorage.getItem(CAMPAIGN_META_KEY);
      return saved ? JSON.parse(saved) : null;
    } catch {
      return null;
    }
  });

  useEffect(() => {
    if (campaignMeta) {
      sessionStorage.setItem(CAMPAIGN_META_KEY, JSON.stringify(campaignMeta));
    } else {
      sessionStorage.removeItem(CAMPAIGN_META_KEY);
    }
  }, [campaignMeta]);

  const fetchJobStatus = async (id) => {
    const res = await apiClient.get(`/jobs/${id}/status`);
    return { job: { ...res.job, _attempts: res.attempts } };
  };

  const { jobs, startPolling } = useJobPolling([], fetchJobStatus, SESSION_KEYS.notification);

  const quillRef = useRef(null);
  const editorWrapperRef = useRef(null);
  const inlineImageCounter = useRef(0);
  const attachmentsRef = useRef(attachments);
  const inlineImageMapRef = useRef(new Map()); // blob: preview URL -> cid

  useEffect(() => {
    attachmentsRef.current = attachments;
  }, [attachments]);

  // Revoke any outstanding preview URLs when this tab unmounts (e.g. switching tabs).
  useEffect(() => {
    return () => {
      inlineImageMapRef.current.forEach((_cid, blobUrl) => URL.revokeObjectURL(blobUrl));
      inlineImageMapRef.current.clear();
    };
  }, []);

  // Quill's default paste/drop behavior embeds images as base64 data URIs, which the
  // backend's cid-based inline-image mechanism can't send. Intercept both in the capture
  // phase (before Quill's own bubble-phase listener sees them), turn the image into a File
  // added to the attachments list, and reference it via cid instead.
  // Side effects (insertEmbed, counter mutation) must stay out of the setAttachments
  // updater below — Strict Mode double-invokes updater functions in dev, and an impure
  // updater would run those side effects twice per paste.
  useEffect(() => {
    const wrapper = editorWrapperRef.current;
    if (!wrapper) return;

    // Real OS clipboard/drag data doesn't reliably surface an image/* entry in .items
    // (some browsers only populate .files for file-based copies, or report a
    // generic/empty type on the DataTransferItem), so check both and trust the
    // resulting File's own .type rather than the item's reported MIME type alone.
    const extractImageFile = (dataTransfer) => {
      if (!dataTransfer) return null;
      const candidates = [
        ...Array.from(dataTransfer.files || []),
        ...Array.from(dataTransfer.items || [])
          .filter((item) => item.kind === 'file')
          .map((item) => item.getAsFile())
          .filter(Boolean),
      ];
      return candidates.find((f) => f.type.startsWith('image/')) || null;
    };

    const insertInlineImage = (file) => {
      if (attachmentsRef.current.length >= 5) {
        setError('Maximum 5 attachments allowed (inline images count too)');
        return;
      }

      const ext = (file.type.split('/')[1] || 'png').toLowerCase();
      inlineImageCounter.current += 1;
      const filename = `inline-image-${Date.now()}-${inlineImageCounter.current}.${ext}`;
      const namedFile = new File([file], filename, { type: file.type });
      const cid = filename.replace(/[^a-zA-Z0-9]/g, '');

      // cid: URLs can't be rendered by a plain browser (only inside an assembled email),
      // so show a real local preview here and swap it for the cid: reference on submit.
      const previewUrl = URL.createObjectURL(namedFile);
      inlineImageMapRef.current.set(previewUrl, cid);

      const quill = quillRef.current?.getEditor();
      if (quill) {
        const range = quill.getSelection(true);
        const index = range ? range.index : quill.getLength();
        quill.insertEmbed(index, 'image', previewUrl, 'user');
        quill.setSelection(index + 1, 0, 'user');
      }

      setAttachments((prev) => [...prev, namedFile]);
    };

    const handlePasteCapture = (e) => {
      const file = extractImageFile(e.clipboardData);
      if (!file) return;
      e.preventDefault();
      e.stopPropagation();
      insertInlineImage(file);
    };

    const handleDropCapture = (e) => {
      const file = extractImageFile(e.dataTransfer);
      if (!file) return;
      e.preventDefault();
      e.stopPropagation();
      insertInlineImage(file);
    };

    wrapper.addEventListener('paste', handlePasteCapture, true);
    wrapper.addEventListener('drop', handleDropCapture, true);
    return () => {
      wrapper.removeEventListener('paste', handlePasteCapture, true);
      wrapper.removeEventListener('drop', handleDropCapture, true);
    };
  }, []);

  const handleFileChange = (e) => {
    if (e.target.files && e.target.files.length > 0) {
      setRecipientsFile(e.target.files[0]);
    }
  };

  const handleAttachmentsChange = (e) => {
    if (e.target.files) {
      const newFiles = Array.from(e.target.files);
      if (attachments.length + newFiles.length > 5) {
        setError('Maximum 5 attachments allowed');
        return;
      }
      setAttachments([...attachments, ...newFiles]);
    }
  };

  const removeAttachment = (index) => {
    setAttachments(attachments.filter((_, i) => i !== index));
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    setError('');

    if (!recipientsText && !recipientsFile) {
      setError('Please provide recipients either via text or file upload.');
      return;
    }

    setSubmitting(true);
    try {
      // Swap each inline image's local blob: preview URL for its real cid: reference —
      // the editor shows a live preview, but the backend/email need the cid form.
      let outgoingBody = body;
      inlineImageMapRef.current.forEach((cid, blobUrl) => {
        outgoingBody = outgoingBody.split(blobUrl).join(`cid:${cid}`);
      });

      const formData = new FormData();
      if (name) formData.append('name', name);
      if (recipientsText) formData.append('recipients_text', recipientsText);
      if (recipientsFile) formData.append('recipients_file', recipientsFile);
      formData.append('subject', subject);
      formData.append('body', outgoingBody);

      attachments.forEach((file) => {
        formData.append('attachments', file);
      });

      const res = await apiClient.post('/jobs/notification/campaign', formData);
      
      let initialJobsToPoll = res.jobs || [];
      if (initialJobsToPoll.length === 0 && res.job_count > 0) {
        // Fallback: Fetch latest jobs
        const latestJobs = await apiClient.get('/jobs?job_type=NOTIFICATION');
        initialJobsToPoll = latestJobs.jobs.filter(j => j.campaign_id === res.campaign.id);
      }
      
      setCampaignMeta(res.campaign);
      startPolling(initialJobsToPoll);
      
      // Clear form
      setName('');
      setRecipientsText('');
      setRecipientsFile(null);
      setSubject('');
      setBody('');
      setAttachments([]);
      inlineImageMapRef.current.forEach((_cid, blobUrl) => URL.revokeObjectURL(blobUrl));
      inlineImageMapRef.current.clear();
      // we reset file input using DOM or state
      const fileInput = document.getElementById('recipients_file');
      if (fileInput) fileInput.value = '';
    } catch (err) {
      setError(err.message);
    } finally {
      setSubmitting(false);
    }
  };

  // Calculate aggregate stats for results panel
  const totalRecipients = jobs.length;
  const sent = jobs.filter(j => j.status === 'COMPLETED').length;
  const retrying = jobs.filter(j => j.status === 'RETRYING').length;
  const deadLettered = jobs.filter(j => j.status === 'DEAD_LETTERED').length;

  return (
    <div>
      <form onSubmit={handleSubmit} className="bg-white rounded-xl p-6 border border-gray-200 shadow-sm mb-8">
        <h2 className="text-lg font-semibold text-gray-900 mb-6">Create Notification Campaign</h2>
        
        {error && (
          <div className="bg-red-50 text-red-700 px-4 py-3 rounded-lg mb-6 text-sm border border-red-200">
            {error}
          </div>
        )}
        
        <div className="space-y-6">
          <div>
            <label className="block text-sm font-medium text-gray-700 mb-1">Campaign Name (Optional)</label>
            <input
              type="text"
              className="w-full border border-gray-300 rounded-lg shadow-sm py-2 px-3 focus:outline-none focus:ring-primary-500 focus:border-primary-500 sm:text-sm"
              value={name}
              onChange={(e) => setName(e.target.value)}
              placeholder="e.g. Q3 Newsletter"
            />
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
            <div>
              <label className="block text-sm font-medium text-gray-700 mb-1">Recipients (Manual)</label>
              <textarea
                rows={4}
                className="w-full border border-gray-300 rounded-lg shadow-sm py-2 px-3 focus:outline-none focus:ring-primary-500 focus:border-primary-500 sm:text-sm"
                value={recipientsText}
                onChange={(e) => setRecipientsText(e.target.value)}
                placeholder="Enter one email per line"
              />
            </div>
            <div>
              <label className="block text-sm font-medium text-gray-700 mb-1">Recipients (File)</label>
              <div className="mt-1 flex justify-center px-6 pt-5 pb-6 border-2 border-gray-300 border-dashed rounded-lg hover:bg-gray-50 transition-colors">
                <div className="space-y-1 text-center">
                  <div className="flex text-sm text-gray-600 justify-center">
                    <label className="relative cursor-pointer bg-white rounded-md font-medium text-primary-600 hover:text-primary-500 focus-within:outline-none">
                      <span>Upload CSV/XLSX</span>
                      <input id="recipients_file" type="file" className="sr-only" accept=".csv, .xlsx, .xls" onChange={handleFileChange} />
                    </label>
                  </div>
                  <p className="text-xs text-gray-500">Emails are extracted automatically from any column</p>
                  {recipientsFile && (
                    <p className="text-sm font-medium text-green-600 mt-2">{recipientsFile.name}</p>
                  )}
                </div>
              </div>
            </div>
          </div>

          <div>
            <label className="block text-sm font-medium text-gray-700 mb-1">Subject</label>
            <input
              type="text"
              required
              className="w-full border border-gray-300 rounded-lg shadow-sm py-2 px-3 focus:outline-none focus:ring-primary-500 focus:border-primary-500 sm:text-sm"
              value={subject}
              onChange={(e) => setSubject(e.target.value)}
            />
          </div>

          <div>
            <label className="block text-sm font-medium text-gray-700 mb-1">Message Body</label>
            <div className="bg-white" ref={editorWrapperRef}>
              <ReactQuill
                ref={quillRef}
                theme="snow"
                value={body}
                onChange={setBody}
                className="h-64 mb-12"
              />
            </div>
            <p className="text-xs text-gray-500 mt-1">Pasted images are sent inline and also count toward the 5-attachment limit.</p>
          </div>

          <div>
            <label className="block text-sm font-medium text-gray-700 mb-1">Attachments (Max 5)</label>
            <input
              type="file"
              multiple
              className="block w-full text-sm text-gray-500 file:mr-4 file:py-2 file:px-4 file:rounded-lg file:border-0 file:text-sm file:font-semibold file:bg-primary-50 file:text-primary-700 hover:file:bg-primary-100"
              onChange={handleAttachmentsChange}
            />
            {attachments.length > 0 && (
              <ul className="mt-3 space-y-2">
                {attachments.map((file, idx) => (
                  <li key={idx} className="flex justify-between items-center text-sm bg-gray-50 px-3 py-2 rounded-lg border border-gray-100">
                    <span className="text-gray-700 truncate">{file.name}</span>
                    <button type="button" onClick={() => removeAttachment(idx)} className="text-red-500 hover:text-red-700 ml-4 font-bold">×</button>
                  </li>
                ))}
              </ul>
            )}
          </div>
          
          <div className="pt-4">
            <button
              type="submit"
              disabled={submitting || !body || !subject}
              className="py-2.5 px-6 border border-transparent rounded-lg shadow-sm text-sm font-medium text-white bg-gradient-to-r from-primary-600 to-blue-500 hover:from-primary-700 hover:to-blue-600 focus:outline-none focus:ring-2 focus:ring-offset-2 focus:ring-primary-500 disabled:opacity-50"
            >
              {submitting ? 'Sending Campaign...' : 'Submit Campaign'}
            </button>
          </div>
        </div>
      </form>

      <AnimatePresence>
        {campaignMeta && jobs.length > 0 && (
          <motion.div
            initial={{ opacity: 0, height: 0 }}
            animate={{ opacity: 1, height: 'auto' }}
            exit={{ opacity: 0, height: 0 }}
            className="overflow-hidden"
          >
            <div className="bg-white rounded-xl border border-gray-200 shadow-sm p-6 mb-8">
              <div className="mb-6">
                <h3 className="text-lg font-bold text-gray-900">{campaignMeta.name || 'Notification Campaign'}</h3>
                <ProgressBar completed={sent + deadLettered} total={totalRecipients} />
              </div>

              <div className="grid grid-cols-2 md:grid-cols-4 gap-4 mb-8">
                <StatCard title="Total Recipients" value={totalRecipients} index={0} />
                <StatCard title="Sent" value={sent} index={1} />
                <StatCard title="Retrying" value={retrying} index={2} />
                <StatCard title="Dead-Lettered" value={deadLettered} index={3} />
              </div>

              <div>
                <h4 className="text-sm font-semibold text-gray-900 mb-3">Job Details</h4>
                <div className="overflow-x-auto">
                  <table className="min-w-full divide-y divide-gray-200">
                    <thead className="bg-gray-50">
                      <tr>
                        <th className="px-4 py-3 text-left text-xs font-medium text-gray-500 uppercase">Email</th>
                        <th className="px-4 py-3 text-left text-xs font-medium text-gray-500 uppercase">Status</th>
                        <th className="px-4 py-3 text-left text-xs font-medium text-gray-500 uppercase">Attempts</th>
                        <th className="px-4 py-3 text-left text-xs font-medium text-gray-500 uppercase">Last Updated</th>
                      </tr>
                    </thead>
                    <tbody className="bg-white divide-y divide-gray-200">
                      {jobs.map((job) => (
                        <tr key={job.id}>
                          <td className="px-4 py-3 whitespace-nowrap text-sm text-gray-900">{job.payload?.to}</td>
                          <td className="px-4 py-3 whitespace-nowrap"><StatusBadge status={job.status} /></td>
                          <td className="px-4 py-3 whitespace-nowrap text-sm text-gray-500">{job.attempt_count} / {job.max_attempts}</td>
                          <td className="px-4 py-3 whitespace-nowrap text-sm text-gray-500">
                            {new Date(job.updated_at).toLocaleString()}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </div>
            </div>
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
}
