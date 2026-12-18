'use strict';

/* ===========================================================================
   tools_memory — persistent storage for tools, folders, files, certification,
   and intermediate memory. All data lives on E:\ drive for durability.
   =========================================================================== */

const fs = require('fs');
const path = require('path');
const crypto = require('crypto');

const MEMORY_ROOT = 'E:\\airflow_migration_project\\tools_memory';
const FOLDERS_DIR = path.join(MEMORY_ROOT, 'folders');
const FILES_DIR = path.join(MEMORY_ROOT, 'files');
const CERT_DIR = path.join(MEMORY_ROOT, 'certification');
const INTERMEDIATE_DIR = path.join(MEMORY_ROOT, 'intermediate');

/* Ensure all directories exist */
[MEMORY_ROOT, FOLDERS_DIR, FILES_DIR, CERT_DIR, INTERMEDIATE_DIR].forEach(dir => {
    if (!fs.existsSync(dir)) fs.mkdirSync(dir, { recursive: true });
});

/* ---- Helper functions ---- */
function safeRead(filePath) {
    try {
        if (fs.existsSync(filePath)) {
            return JSON.parse(fs.readFileSync(filePath, 'utf8'));
        }
    } catch (e) { }
    return null;
}

function safeWrite(filePath, data) {
    try {
        fs.writeFileSync(filePath, JSON.stringify(data, null, 2), 'utf8');
        return true;
    } catch (e) {
        console.error('tools_memory write error:', e.message);
        return false;
    }
}

function generateId() {
    return crypto.randomBytes(8).toString('hex');
}

function now() {
    return Date.now();
}

/* ---- FOLDERS API ---- */
function listFolders() {
    const indexPath = path.join(FOLDERS_DIR, 'index.json');
    return safeRead(indexPath) || { folders: [], updated: now() };
}

function createFolder(name, parentId = null, description = '') {
    const index = listFolders();
    const folder = {
        id: generateId(),
        name,
        parentId,
        description,
        created: now(),
        updated: now(),
        fileCount: 0,
        subfolderCount: 0
    };
    index.folders.push(folder);
    index.updated = now();
    safeWrite(path.join(FOLDERS_DIR, 'index.json'), index);
    /* Create folder directory for files */
    fs.mkdirSync(path.join(FOLDERS_DIR, folder.id), { recursive: true });
    return folder;
}

function updateFolder(id, updates) {
    const index = listFolders();
    const idx = index.folders.findIndex(f => f.id === id);
    if (idx === -1) return null;
    index.folders[idx] = { ...index.folders[idx], ...updates, updated: now() };
    index.updated = now();
    safeWrite(path.join(FOLDERS_DIR, 'index.json'), index);
    return index.folders[idx];
}

function deleteFolder(id) {
    const index = listFolders();
    index.folders = index.folders.filter(f => f.id !== id);
    index.updated = now();
    safeWrite(path.join(FOLDERS_DIR, 'index.json'), index);
    /* Remove folder directory */
    const folderDir = path.join(FOLDERS_DIR, id);
    if (fs.existsSync(folderDir)) fs.rmSync(folderDir, { recursive: true, force: true });
    return true;
}

function getFolder(id) {
    const index = listFolders();
    return index.folders.find(f => f.id === id) || null;
}

/* ---- FILES API ---- */
function listFiles(folderId = null) {
    const indexPath = path.join(FILES_DIR, 'index.json');
    const index = safeRead(indexPath) || { files: [], updated: now() };
    if (folderId) {
        return { ...index, files: index.files.filter(f => f.folderId === folderId) };
    }
    return index;
}

function createFile(name, content, folderId = null, mimeType = 'text/plain', metadata = {}) {
    const index = listFiles();
    const file = {
        id: generateId(),
        name,
        folderId,
        mimeType,
        size: Buffer.byteLength(content, 'utf8'),
        metadata,
        created: now(),
        updated: now()
    };
    index.files.push(file);
    index.updated = now();
    safeWrite(path.join(FILES_DIR, 'index.json'), index);
    /* Store file content */
    const contentPath = path.join(FILES_DIR, file.id + '.content');
    fs.writeFileSync(contentPath, content, 'utf8');
    return file;
}

function updateFile(id, updates) {
    const index = listFiles();
    const idx = index.files.findIndex(f => f.id === id);
    if (idx === -1) return null;
    const oldContentPath = path.join(FILES_DIR, id + '.content');
    if (updates.content !== undefined) {
        fs.writeFileSync(oldContentPath, updates.content, 'utf8');
        updates.size = Buffer.byteLength(updates.content, 'utf8');
        delete updates.content;
    }
    index.files[idx] = { ...index.files[idx], ...updates, updated: now() };
    index.updated = now();
    safeWrite(path.join(FILES_DIR, 'index.json'), index);
    return index.files[idx];
}

function getFile(id) {
    const index = listFiles();
    const file = index.files.find(f => f.id === id);
    if (!file) return null;
    const contentPath = path.join(FILES_DIR, id + '.content');
    const content = fs.existsSync(contentPath) ? fs.readFileSync(contentPath, 'utf8') : '';
    return { ...file, content };
}

function deleteFile(id) {
    const index = listFiles();
    index.files = index.files.filter(f => f.id !== id);
    index.updated = now();
    safeWrite(path.join(FILES_DIR, 'index.json'), index);
    const contentPath = path.join(FILES_DIR, id + '.content');
    if (fs.existsSync(contentPath)) fs.unlinkSync(contentPath);
    return true;
}

/* ---- CERTIFICATION API ---- */
function listCertifications() {
    const indexPath = path.join(CERT_DIR, 'index.json');
    return safeRead(indexPath) || { certifications: [], updated: now() };
}

function createCertification(toolId, toolName, status, details = {}, evidence = []) {
    const index = listCertifications();
    const cert = {
        id: generateId(),
        toolId,
        toolName,
        status, /* 'pending' | 'certified' | 'failed' | 'revoked' */
        details,
        evidence,
        created: now(),
        updated: now(),
        certifiedAt: status === 'certified' ? now() : null
    };
    index.certifications.push(cert);
    index.updated = now();
    safeWrite(path.join(CERT_DIR, 'index.json'), index);
    return cert;
}

function updateCertification(id, updates) {
    const index = listCertifications();
    const idx = index.certifications.findIndex(c => c.id === id);
    if (idx === -1) return null;
    if (updates.status === 'certified' && !index.certifications[idx].certifiedAt) {
        updates.certifiedAt = now();
    }
    index.certifications[idx] = { ...index.certifications[idx], ...updates, updated: now() };
    index.updated = now();
    safeWrite(path.join(CERT_DIR, 'index.json'), index);
    return index.certifications[idx];
}

function getCertification(id) {
    const index = listCertifications();
    return index.certifications.find(c => c.id === id) || null;
}

function getCertificationsByTool(toolId) {
    const index = listCertifications();
    return index.certifications.filter(c => c.toolId === toolId);
}

/* ---- INTERMEDIATE MEMORY API ---- */
function listIntermediate() {
    const indexPath = path.join(INTERMEDIATE_DIR, 'index.json');
    return safeRead(indexPath) || { items: [], updated: now() };
}

function createIntermediate(key, value, tags = [], ttl = null) {
    const index = listIntermediate();
    const item = {
        id: generateId(),
        key,
        value,
        tags,
        created: now(),
        updated: now(),
        expiresAt: ttl ? now() + ttl : null
    };
    index.items.push(item);
    index.updated = now();
    safeWrite(path.join(INTERMEDIATE_DIR, 'index.json'), index);
    return item;
}

function getIntermediate(key) {
    const index = listIntermediate();
    return index.items.find(i => i.key === key && (!i.expiresAt || i.expiresAt > now())) || null;
}

function updateIntermediate(key, value, tags = []) {
    const index = listIntermediate();
    const idx = index.items.findIndex(i => i.key === key);
    if (idx === -1) {
        return createIntermediate(key, value, tags);
    }
    index.items[idx] = { ...index.items[idx], value, tags, updated: now() };
    index.updated = now();
    safeWrite(path.join(INTERMEDIATE_DIR, 'index.json'), index);
    return index.items[idx];
}

function deleteIntermediate(key) {
    const index = listIntermediate();
    index.items = index.items.filter(i => i.key !== key);
    index.updated = now();
    safeWrite(path.join(INTERMEDIATE_DIR, 'index.json'), index);
    return true;
}

function cleanupExpired() {
    const index = listIntermediate();
    const before = index.items.length;
    index.items = index.items.filter(i => !i.expiresAt || i.expiresAt > now());
    if (index.items.length !== before) {
        index.updated = now();
        safeWrite(path.join(INTERMEDIATE_DIR, 'index.json'), index);
    }
    return before - index.items.length;
}

/* ---- Export all ---- */
module.exports = {
    /* Folders */
    listFolders,
    createFolder,
    updateFolder,
    deleteFolder,
    getFolder,
    /* Files */
    listFiles,
    createFile,
    updateFile,
    getFile,
    deleteFile,
    /* Certifications */
    listCertifications,
    createCertification,
    updateCertification,
    getCertification,
    getCertificationsByTool,
    /* Intermediate */
    listIntermediate,
    createIntermediate,
    getIntermediate,
    updateIntermediate,
    deleteIntermediate,
    cleanupExpired
};

// time: real 2026-12-16T04:04:04.428Z  |  warped 2026-12-16T04:04:25.619Z (+00:00:12.976)  |  5.0x  |  saved 12.976s  |  real 00:00:06.488  |  modelled 00:00:19.464  |  Bot-Photal release: setup wizard, welcome page, bootable ISO, model preference, warp 5x
