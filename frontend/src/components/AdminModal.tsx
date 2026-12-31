"use client";

import {
  useEffect,
  useRef,
  useState,
  type ChangeEvent,
  type DragEvent,
  type FormEvent,
} from "react";
import {
  CheckCircle2,
  CloudUpload,
  Eye,
  EyeOff,
  FileText,
  FileUp,
  Loader2,
  UserPlus,
  X,
} from "lucide-react";
import {
  adminCreateUser,
  ApiError,
  uploadPolicyDocument,
} from "@/lib/api";
import type { UserRole } from "@/lib/types";

interface AdminModalProps {
  isOpen: boolean;
  onClose: () => void;
}

type AdminTab = "users" | "documents";

const DEPARTMENTS = ["HR", "Finance", "IT", "ALL"] as const;
const ROLES: UserRole[] = ["employee", "manager", "admin"];

function formatFileSize(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  const kb = bytes / 1024;
  if (kb < 1024) return `${kb.toFixed(1)} KB`;
  const mb = kb / 1024;
  return `${mb.toFixed(1)} MB`;
}

function isPdfFile(file: File): boolean {
  return (
    file.type === "application/pdf" ||
    file.name.toLowerCase().endsWith(".pdf")
  );
}

export default function AdminModal({ isOpen, onClose }: AdminModalProps) {
  const [activeTab, setActiveTab] = useState<AdminTab>("users");

  // Add User state
  const [fullName, setFullName] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const [role, setRole] = useState<UserRole>("employee");
  const [department, setDepartment] = useState<string>("Finance");
  const [isCreatingUser, setIsCreatingUser] = useState(false);
  const [userError, setUserError] = useState<string | null>(null);
  const [userSuccess, setUserSuccess] = useState<string | null>(null);

  // Upload Policy PDF state
  const [selectedFile, setSelectedFile] = useState<File | null>(null);
  const [docDepartment, setDocDepartment] = useState<string>("HR");
  const [accessLevel, setAccessLevel] = useState<string>("employee");
  const [isDragging, setIsDragging] = useState(false);
  const [isUploading, setIsUploading] = useState(false);
  const [uploadError, setUploadError] = useState<string | null>(null);
  const [uploadSuccess, setUploadSuccess] = useState<string | null>(null);

  const modalRef = useRef<HTMLDivElement | null>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const dragDepthRef = useRef(0);

  // Escape to close + focus trap inside modal
  useEffect(() => {
    if (!isOpen) return;

    const modalEl = modalRef.current;
    const previousActive = document.activeElement as HTMLElement | null;

    const getFocusable = () => {
      if (!modalEl) return [] as HTMLElement[];
      return Array.from(
        modalEl.querySelectorAll<HTMLElement>(
          'button:not([disabled]), [href], input:not([disabled]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])'
        )
      ).filter((el) => el.offsetParent !== null);
    };

    const focusableOnOpen = getFocusable();
    if (focusableOnOpen.length > 0) {
      focusableOnOpen[0].focus();
    }

    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        e.preventDefault();
        onClose();
        return;
      }

      if (e.key === "Tab") {
        const focusable = getFocusable();
        if (focusable.length === 0) return;

        const first = focusable[0];
        const last = focusable[focusable.length - 1];

        if (e.shiftKey) {
          if (
            document.activeElement === first ||
            !modalEl?.contains(document.activeElement)
          ) {
            e.preventDefault();
            last.focus();
          }
        } else {
          if (
            document.activeElement === last ||
            !modalEl?.contains(document.activeElement)
          ) {
            e.preventDefault();
            first.focus();
          }
        }
      }
    };

    document.addEventListener("keydown", handleKeyDown);
    return () => {
      document.removeEventListener("keydown", handleKeyDown);
      previousActive?.focus();
    };
  }, [isOpen, onClose]);

  if (!isOpen) return null;

  const handleCreateUser = async (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    setUserError(null);
    setUserSuccess(null);

    const trimmedName = fullName.trim();
    const trimmedEmail = email.trim();

    if (!trimmedName) {
      setUserError("Full name is required.");
      return;
    }
    if (!trimmedEmail) {
      setUserError("Email is required.");
      return;
    }
    if (!password || password.length < 6) {
      setUserError("Temporary password must be at least 6 characters.");
      return;
    }

    setIsCreatingUser(true);
    try {
      const created = await adminCreateUser({
        full_name: trimmedName,
        email: trimmedEmail,
        password,
        role,
        department,
      });
      setUserSuccess(
        `Created ${created.email} (${created.role}, ${created.department}).`
      );
      setFullName("");
      setEmail("");
      setPassword("");
      setShowPassword(false);
      setRole("employee");
      setDepartment("Finance");
    } catch (err) {
      setUserError(
        err instanceof ApiError
          ? err.message
          : err instanceof Error
            ? err.message
            : "Failed to create user."
      );
    } finally {
      setIsCreatingUser(false);
    }
  };

  const acceptFile = (file: File | null) => {
    setUploadError(null);
    setUploadSuccess(null);

    if (!file) return;

    if (!isPdfFile(file)) {
      setUploadError(
        "Only PDF files are accepted. Please select a .pdf document."
      );
      setSelectedFile(null);
      if (fileInputRef.current) {
        fileInputRef.current.value = "";
      }
      return;
    }

    setSelectedFile(file);
  };

  const handleFileChange = (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0] ?? null;
    acceptFile(file);
  };

  const handleRemoveFile = () => {
    setSelectedFile(null);
    setUploadError(null);
    setUploadSuccess(null);
    if (fileInputRef.current) {
      fileInputRef.current.value = "";
    }
  };

  const handleDragEnter = (e: DragEvent<HTMLDivElement>) => {
    e.preventDefault();
    e.stopPropagation();
    if (isUploading) return;
    dragDepthRef.current += 1;
    setIsDragging(true);
  };

  const handleDragOver = (e: DragEvent<HTMLDivElement>) => {
    e.preventDefault();
    e.stopPropagation();
    if (isUploading) return;
    e.dataTransfer.dropEffect = "copy";
    if (!isDragging) setIsDragging(true);
  };

  const handleDragLeave = (e: DragEvent<HTMLDivElement>) => {
    e.preventDefault();
    e.stopPropagation();
    dragDepthRef.current = Math.max(0, dragDepthRef.current - 1);
    if (dragDepthRef.current === 0) {
      setIsDragging(false);
    }
  };

  const handleDrop = (e: DragEvent<HTMLDivElement>) => {
    e.preventDefault();
    e.stopPropagation();
    dragDepthRef.current = 0;
    setIsDragging(false);
    if (isUploading) return;

    const file = e.dataTransfer.files?.[0] ?? null;
    acceptFile(file);
  };

  const handleUploadDocument = async (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    setUploadError(null);
    setUploadSuccess(null);

    if (!selectedFile) {
      setUploadError("Please select a PDF policy document to upload.");
      return;
    }

    setIsUploading(true);
    try {
      const res = await uploadPolicyDocument(
        selectedFile,
        docDepartment,
        accessLevel
      );

      if (res.status === "skipped") {
        setUploadSuccess(
          (res.message as string) || "Identical document already indexed."
        );
      } else {
        setUploadSuccess(
          (res.message as string) ||
            `Indexed "${selectedFile.name}" successfully.`
        );
      }

      setSelectedFile(null);
      if (fileInputRef.current) {
        fileInputRef.current.value = "";
      }
    } catch (err) {
      setUploadError(
        err instanceof ApiError
          ? err.message
          : err instanceof Error
            ? err.message
            : "Failed to upload document."
      );
    } finally {
      setIsUploading(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 backdrop-blur-[1px] p-4"
      onClick={onClose}
      role="dialog"
      aria-modal="true"
      aria-labelledby="admin-modal-title"
    >
      <div
        ref={modalRef}
        className="w-full max-w-[540px] rounded-[16px] bg-card border border-border shadow-[var(--shadow-soft)] overflow-hidden"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header */}
        <div className="flex items-center justify-between px-7 pt-6 pb-4">
          <h2
            id="admin-modal-title"
            className="font-serif text-[22px] font-medium text-text leading-tight"
          >
            Admin Panel
          </h2>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close admin panel"
            className="p-1.5 rounded-[8px] text-muted hover:text-text hover:bg-user-bubble transition-colors cursor-pointer"
          >
            <X className="h-4 w-4" strokeWidth={1.9} />
          </button>
        </div>

        {/* Underline Tabs */}
        <div className="flex items-center gap-6 px-7 border-b border-border">
          <button
            type="button"
            onClick={() => setActiveTab("users")}
            className={`relative pb-3 text-[13px] font-medium flex items-center gap-2 transition-colors cursor-pointer ${
              activeTab === "users"
                ? "text-text"
                : "text-muted hover:text-text"
            }`}
          >
            <UserPlus className="h-3.5 w-3.5" strokeWidth={1.9} />
            <span>Add User</span>
            {activeTab === "users" && (
              <span className="absolute left-0 right-0 bottom-0 h-[2px] rounded-full bg-accent" />
            )}
          </button>

          <button
            type="button"
            onClick={() => setActiveTab("documents")}
            className={`relative pb-3 text-[13px] font-medium flex items-center gap-2 transition-colors cursor-pointer ${
              activeTab === "documents"
                ? "text-text"
                : "text-muted hover:text-text"
            }`}
          >
            <FileUp className="h-3.5 w-3.5" strokeWidth={1.9} />
            <span>Upload Policy PDF</span>
            {activeTab === "documents" && (
              <span className="absolute left-0 right-0 bottom-0 h-[2px] rounded-full bg-accent" />
            )}
          </button>
        </div>

        {/* Body */}
        <div className="px-7 py-6">
          {activeTab === "users" ? (
            <form onSubmit={handleCreateUser} noValidate className="space-y-4">
              {/* Full name & Email side by side */}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <label
                    htmlFor="admin-full-name"
                    className="block text-[12.5px] font-medium text-text mb-1.5"
                  >
                    Full name
                  </label>
                  <input
                    id="admin-full-name"
                    type="text"
                    required
                    disabled={isCreatingUser}
                    value={fullName}
                    onChange={(e) => setFullName(e.target.value)}
                    placeholder="Ravi Kumar"
                    className="w-full h-[40px] rounded-[9px] bg-bg border border-border px-3.5 text-[13.5px] text-text placeholder:text-muted/70 outline-none focus:border-accent"
                  />
                </div>

                <div>
                  <label
                    htmlFor="admin-email"
                    className="block text-[12.5px] font-medium text-text mb-1.5"
                  >
                    Email
                  </label>
                  <input
                    id="admin-email"
                    type="email"
                    required
                    disabled={isCreatingUser}
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                    placeholder="ravi@acme.com"
                    className="w-full h-[40px] rounded-[9px] bg-bg border border-border px-3.5 text-[13.5px] text-text placeholder:text-muted/70 outline-none focus:border-accent"
                  />
                </div>
              </div>

              {/* Temporary password with show/hide */}
              <div>
                <label
                  htmlFor="admin-password"
                  className="block text-[12.5px] font-medium text-text mb-1.5"
                >
                  Temporary password
                </label>
                <div className="relative">
                  <input
                    id="admin-password"
                    type={showPassword ? "text" : "password"}
                    required
                    disabled={isCreatingUser}
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    placeholder="Minimum 6 characters"
                    className="w-full h-[40px] rounded-[9px] bg-bg border border-border pl-3.5 pr-10 text-[13.5px] text-text placeholder:text-muted/70 outline-none focus:border-accent"
                  />
                  <button
                    type="button"
                    onClick={() => setShowPassword((prev) => !prev)}
                    aria-label={showPassword ? "Hide password" : "Show password"}
                    className="absolute right-2.5 top-1/2 -translate-y-1/2 p-1 text-muted hover:text-text transition-colors cursor-pointer"
                  >
                    {showPassword ? (
                      <EyeOff className="h-4 w-4" strokeWidth={1.8} />
                    ) : (
                      <Eye className="h-4 w-4" strokeWidth={1.8} />
                    )}
                  </button>
                </div>
              </div>

              {/* Role & Department side by side */}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <label
                    htmlFor="admin-role"
                    className="block text-[12.5px] font-medium text-text mb-1.5"
                  >
                    Role
                  </label>
                  <select
                    id="admin-role"
                    disabled={isCreatingUser}
                    value={role}
                    onChange={(e) => setRole(e.target.value as UserRole)}
                    className="w-full h-[40px] rounded-[9px] bg-bg border border-border px-3 text-[13.5px] text-text outline-none focus:border-accent"
                  >
                    {ROLES.map((r) => (
                      <option key={r} value={r}>
                        {r}
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <label
                    htmlFor="admin-department"
                    className="block text-[12.5px] font-medium text-text mb-1.5"
                  >
                    Department
                  </label>
                  <select
                    id="admin-department"
                    disabled={isCreatingUser}
                    value={department}
                    onChange={(e) => setDepartment(e.target.value)}
                    className="w-full h-[40px] rounded-[9px] bg-bg border border-border px-3 text-[13.5px] text-text outline-none focus:border-accent"
                  >
                    {DEPARTMENTS.map((dept) => (
                      <option key={dept} value={dept}>
                        {dept}
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              {userError && (
                <div
                  role="alert"
                  className="rounded-[9px] bg-warning-bg border border-warning-border px-3.5 py-2.5 text-[12.5px] text-warning-text"
                >
                  {userError}
                </div>
              )}

              {userSuccess && (
                <div className="flex items-center gap-2 rounded-[9px] bg-user-bubble border border-border px-3.5 py-2.5 text-[12.5px] text-text">
                  <CheckCircle2 className="h-4 w-4 text-accent shrink-0" />
                  <span>{userSuccess}</span>
                </div>
              )}

              <button
                type="submit"
                disabled={isCreatingUser}
                className="w-full h-[42px] mt-1 rounded-[10px] bg-accent text-on-accent text-[13.5px] font-semibold flex items-center justify-center gap-2 hover:opacity-90 disabled:opacity-60 cursor-pointer transition-opacity"
              >
                {isCreatingUser ? (
                  <>
                    <Loader2 className="h-4 w-4 animate-spin" />
                    <span>Creating user...</span>
                  </>
                ) : (
                  "Create user"
                )}
              </button>
            </form>
          ) : (
            <form onSubmit={handleUploadDocument} className="space-y-4">
              {/* Dashed accent drop zone */}
              <div
                onClick={() => !isUploading && fileInputRef.current?.click()}
                onDragEnter={handleDragEnter}
                onDragOver={handleDragOver}
                onDragLeave={handleDragLeave}
                onDrop={handleDrop}
                role="button"
                tabIndex={isUploading ? -1 : 0}
                aria-label="Drag and drop a policy PDF or click to browse"
                aria-disabled={isUploading}
                onKeyDown={(e) => {
                  if (isUploading) return;
                  if (e.key === "Enter" || e.key === " ") {
                    e.preventDefault();
                    fileInputRef.current?.click();
                  }
                }}
                className={`rounded-[12px] border-[1.5px] border-dashed px-6 py-10 text-center transition-colors outline-none focus-visible:ring-2 focus-visible:ring-accent ${
                  isUploading
                    ? "border-accent/40 bg-accent/5 opacity-60 cursor-not-allowed"
                    : isDragging
                      ? "border-accent bg-accent/20 ring-2 ring-accent/40 cursor-copy"
                      : "border-accent/60 bg-accent/10 hover:bg-accent/15 hover:border-accent cursor-pointer"
                }`}
              >
                <CloudUpload
                  className={`h-7 w-7 mx-auto mb-3 transition-transform ${
                    isDragging ? "text-accent scale-110" : "text-accent"
                  }`}
                  strokeWidth={1.8}
                />
                <p className="text-[14px] font-semibold text-text">
                  Drag and drop a policy PDF
                </p>
                <p className="mt-1 text-[12.5px] text-muted">
                  or click to browse
                </p>
                <input
                  ref={fileInputRef}
                  type="file"
                  accept="application/pdf,.pdf"
                  disabled={isUploading}
                  onChange={handleFileChange}
                  className="hidden"
                />
              </div>

              {/* Selected file row */}
              {selectedFile && (
                <div className="flex items-center justify-between gap-3 rounded-[10px] bg-bg border border-border px-3.5 py-3">
                  <div className="flex items-center gap-3 min-w-0">
                    <FileText
                      className="h-4 w-4 text-muted shrink-0"
                      strokeWidth={1.8}
                    />
                    <div className="min-w-0">
                      <p className="text-[13px] font-semibold text-text truncate">
                        {selectedFile.name}
                      </p>
                      <p className="text-[11.5px] text-muted">
                        {formatFileSize(selectedFile.size)} · ready to upload
                      </p>
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={handleRemoveFile}
                    disabled={isUploading}
                    aria-label="Remove selected file"
                    className="p-1.5 rounded-[7px] text-muted hover:text-text hover:bg-card transition-colors disabled:opacity-40 cursor-pointer shrink-0"
                  >
                    <X className="h-4 w-4" strokeWidth={1.9} />
                  </button>
                </div>
              )}

              {/* Department & Access Level */}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <label
                    htmlFor="doc-department"
                    className="block text-[12.5px] font-medium text-text mb-1.5"
                  >
                    Department
                  </label>
                  <select
                    id="doc-department"
                    disabled={isUploading}
                    value={docDepartment}
                    onChange={(e) => setDocDepartment(e.target.value)}
                    className="w-full h-[40px] rounded-[9px] bg-bg border border-border px-3 text-[13.5px] text-text outline-none focus:border-accent"
                  >
                    {DEPARTMENTS.map((dept) => (
                      <option key={dept} value={dept}>
                        {dept}
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <label
                    htmlFor="doc-access-level"
                    className="block text-[12.5px] font-medium text-text mb-1.5"
                  >
                    Access level
                  </label>
                  <select
                    id="doc-access-level"
                    disabled={isUploading}
                    value={accessLevel}
                    onChange={(e) => setAccessLevel(e.target.value)}
                    className="w-full h-[40px] rounded-[9px] bg-bg border border-border px-3 text-[13.5px] text-text outline-none focus:border-accent"
                  >
                    {ROLES.map((level) => (
                      <option key={level} value={level}>
                        {level}
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              {uploadError && (
                <div
                  role="alert"
                  className="rounded-[9px] bg-warning-bg border border-warning-border px-3.5 py-2.5 text-[12.5px] text-warning-text"
                >
                  {uploadError}
                </div>
              )}

              {uploadSuccess && (
                <div className="flex items-center gap-2 rounded-[9px] bg-user-bubble border border-border px-3.5 py-2.5 text-[12.5px] text-text">
                  <CheckCircle2 className="h-4 w-4 text-accent shrink-0" />
                  <span>{uploadSuccess}</span>
                </div>
              )}

              <button
                type="submit"
                disabled={isUploading || !selectedFile}
                className="w-full h-[42px] rounded-[10px] bg-accent text-on-accent text-[13.5px] font-semibold flex items-center justify-center gap-2 hover:opacity-90 disabled:opacity-50 disabled:cursor-not-allowed cursor-pointer transition-opacity"
              >
                {isUploading ? (
                  <>
                    <Loader2 className="h-4 w-4 animate-spin" />
                    <span>Uploading document...</span>
                  </>
                ) : (
                  "Upload document"
                )}
              </button>
            </form>
          )}
        </div>
      </div>
    </div>
  );
}