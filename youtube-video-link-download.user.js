// ==UserScript==
// @name         YouTube 频道视频与封面链接提取器（独立文件夹+视频ID归档版）
// @namespace    https://github.com/qyz-admin/iqifui-tools
// @version      0.1.1
// @description  提取页面中所有 ytd-rich-item-renderer 内的视频标题、视频ID、视频链接、会员专享状态和封面图片链接，支持按文件夹（序号.视频名称_video=视频ID/视频名称.ext）批量下载封面图；兼容颜文字等特殊字符安全过滤，下载失败自动建纯序号文件夹并弹窗提示
// @author       iqifui
// @match        https://www.youtube.com/*
// @updateURL    https://raw.githubusercontent.com/qyz-admin/iqifui-tools/main/scripts/youtube-video-link-download.user.js
// @downloadURL  https://raw.githubusercontent.com/qyz-admin/iqifui-tools/main/scripts/youtube-video-link-download.user.js
// @grant        GM_setClipboard
// @grant        GM_download
// @connect      i.ytimg.com
// @connect      yt3.ggpht.com
// @icon         https://www.dlbunny.com/static/v3_theme_01_asset/app/youtube.webp
// ==/UserScript==

(function () {
    'use strict';

    // 安全过滤文件/文件夹名（剔除 Windows 非法字符及生僻颜文字/特殊 Unicode 符号，防止浏览器报非法路径错误）
    function sanitizeFilename(name) {
        if (!name) return 'untitled_video';
        const cleaned = name
            // 1. 先剔除 Windows 明确禁止的字符 \ / : * ? " < > | 以及控制字符
            .replace(/[\\/:*?"<>|\x00-\x1f]/g, '_')
            // 2. 仅保留：中文汉字、英文字母、数字、下划线、横杠、空格、#、常见安全中英文标点（，。！、（）()~～&+-）
            //    其余生僻符号与颜文字统一替换为下划线，避免触发系统命名弹窗报错
            .replace(/[^\u4e00-\u9fa5a-zA-Z0-9_\-\s#，。！、（）()~～&+]/g, '_')
            // 3. 合并连续的下划线或空格
            .replace(/_+/g, '_')
            .replace(/\s+/g, ' ')
            // 4. 去除首尾下划线、空格和末尾的点（防止 Windows 路径异常）
            .replace(/^[_\s.]+|[_\s.]+$/g, '')
            .trim()
            .substring(0, 120);

        return cleaned || 'untitled_video';
    }

    // 从 YouTube 链接中提取 v= 后面和 & 前面的视频 ID（例如 /watch?v=Zb3szIPVB5k&pp=... -> Zb3szIPVB5k）
    function extractVideoId(url) {
        if (!url) return '';
        const match = url.match(/[?&]v=([^&]+)/);
        if (match && match[1]) {
            return match[1].trim();
        }
        // 兼容 shorts 链接格式（如 /shorts/Zb3szIPVB5k）
        const shortsMatch = url.match(/\/shorts\/([^?&/]+)/);
        return shortsMatch && shortsMatch[1] ? shortsMatch[1].trim() : '';
    }

    // 检测视频标题下方是否包含“会员专享”徽章标记
    function extractMemberStatus(item) {
        const badgeTexts = item.querySelectorAll('.ytBadgeShapeText, yt-badge-view-model');
        for (const el of badgeTexts) {
            const text = (el.textContent || '').trim();
            if (text.includes('会员专享')) {
                return '会员专享';
            }
        }
        // 兜底检查整个元数据区域文本
        const metaEl = item.querySelector('.ytLockupMetadataViewModelMetadata');
        if (metaEl && metaEl.textContent && metaEl.textContent.includes('会员专享')) {
            return '会员专享';
        }
        return '';
    }

    // 核心提取逻辑
    function extractYouTubeItems() {
        const items = document.querySelectorAll('ytd-rich-item-renderer.ytdRichItemRendererHost');
        const results = [];

        items.forEach((item, index) => {
            // 1. 提取视频链接和标题
            const titleLinkEl = item.querySelector('a.ytLockupMetadataViewModelTitle') || item.querySelector('a[href*="/watch?v="]');
            const rawHref = titleLinkEl ? titleLinkEl.getAttribute('href') : '';
            const videoUrl = rawHref ? (rawHref.startsWith('http') ? rawHref : `https://www.youtube.com${rawHref}`) : '';

            // 2. 提取视频 ID（v= 后面和 & 前面的字符串）
            const videoId = extractVideoId(videoUrl || rawHref);

            // 提取标题文本
            const titleSpan = titleLinkEl ? titleLinkEl.querySelector('span') : null;
            const title = titleSpan ? titleSpan.textContent.trim() : (titleLinkEl ? titleLinkEl.textContent.trim() : '');

            // 3. 检测是否为“会员专享”
            const memberStatus = extractMemberStatus(item);

            // 4. 提取图片链接（兼容懒加载与高清图）
            const imgEl = item.querySelector('img.ytCoreImageHost') || item.querySelector('yt-thumbnail-view-model img');
            let imgUrl = '';
            if (imgEl) {
                imgUrl = imgEl.getAttribute('src') || imgEl.dataset.src || '';
            }
            // 若未加载出 img src，可通过视频 ID 拼接默认高清封面作为兜底
            if (!imgUrl && videoId) {
                imgUrl = `https://i.ytimg.com/vi/${videoId}/hq720.jpg`;
            }

            if (videoUrl || imgUrl) {
                results.push({
                    index: index + 1,
                    videoId: videoId,
                    title: title || `video_${index + 1}`,
                    memberStatus: memberStatus,
                    videoUrl: videoUrl,
                    imageUrl: imgUrl
                });
            }
        });

        return results;
    }

    // 导出为 CSV 文件
    function downloadCSV(data) {
        const headers = ['序号,视频ID,视频标题,视频类型/备注,视频链接,图片链接'];
        const rows = data.map(row => {
            const safeTitle = `"${(row.title || '').replace(/"/g, '""')}"`;
            return `${row.index},${row.videoId || ''},${safeTitle},${row.memberStatus || ''},${row.videoUrl},${row.imageUrl}`;
        });
        const csvContent = '\uFEFF' + headers.concat(rows).join('\n');
        const blob = new Blob([csvContent], { type: 'text/csv;charset=utf-8;' });
        const url = URL.createObjectURL(blob);
        const a = document.createElement('a');
        a.href = url;
        a.download = `youtube_videos_${Date.now()}.csv`;
        a.click();
        URL.revokeObjectURL(url);
    }

    // 当图片下载失败时，在对应纯序号文件夹下生成一个占位说明文件，从而在本地创建出该序号文件夹
    function createFallbackSeqFolder(seq, videoId, title, memberStatus, videoUrl, reason) {
        return new Promise((resolve) => {
            const noteText = `图片下载失败\n序号: ${seq}\n视频ID: ${videoId || '无'}\n视频类型: ${memberStatus || '普通视频'}\n视频链接名称: ${title}\n视频链接: ${videoUrl || '无'}\n失败原因: ${reason || '网络或链接失效'}\n`;
            const blob = new Blob([noteText], { type: 'text/plain;charset=utf-8' });
            const blobUrl = URL.createObjectURL(blob);
            GM_download({
                url: blobUrl,
                name: `${seq}/下载失败说明.txt`,
                saveAs: false,
                onload: () => {
                    URL.revokeObjectURL(blobUrl);
                    resolve();
                },
                onerror: () => {
                    URL.revokeObjectURL(blobUrl);
                    resolve();
                },
                ontimeout: () => {
                    URL.revokeObjectURL(blobUrl);
                    resolve();
                }
            });
        });
    }

    // 批量下载图片到本地（为每张图片创建独立文件夹：序号.视频名称_video=视频ID/图片名称.ext）
    async function downloadAllImages(data, statusEl, btnEl) {
        if (data.length === 0) {
            statusEl.textContent = '未找到可下载的视频列表，请确认页面已加载内容';
            return;
        }

        if (typeof GM_download === 'undefined') {
            statusEl.textContent = '错误：当前环境不支持 GM_download 创建子文件夹';
            return;
        }

        btnEl.disabled = true;
        btnEl.style.opacity = '0.6';
        btnEl.style.cursor = 'not-allowed';

        let successCount = 0;
        const failedItems = [];

        // 根据总数动态补零对齐序号（例如总数 >= 100 时生成 001, 002...）
        const padLength = Math.max(2, String(data.length).length);

        for (let i = 0; i < data.length; i++) {
            const item = data[i];
            const seq = String(i + 1).padStart(padLength, '0');
            const cleanTitle = sanitizeFilename(item.title);
            const safeVideoId = sanitizeFilename(item.videoId || '');

            // 若无图片链接，走失败兜底
            if (!item.imageUrl) {
                statusEl.textContent = `处理中 (${i + 1}/${data.length}): [${seq}] 无图片链接，创建序号文件夹...`;
                await createFallbackSeqFolder(seq, item.videoId, item.title, item.memberStatus, item.videoUrl, '未提取到图片链接');
                failedItems.push({ ...item, seq });
                await new Promise(r => setTimeout(r, 200));
                continue;
            }

            // 保持你当前的文件夹命名格式：序号.视频名称_video=视频ID
            const folderName = safeVideoId
                ? `${seq}.${cleanTitle}_video=${safeVideoId}`
                : `${seq}.${cleanTitle}`;

            // 判断图片后缀
            const extMatch = item.imageUrl.match(/\.(jpg|jpeg|png|webp)(?:\?|$)/i);
            const ext = extMatch ? extMatch[1].toLowerCase() : 'jpg';

            // 完整相对路径：文件夹名/图片名.后缀（GM_download 会自动创建子文件夹）
            const filePath = `${folderName}/${cleanTitle}.${ext}`;

            statusEl.textContent = `正在下载 (${i + 1}/${data.length}): ${folderName.slice(0, 18)}...`;

            const result = await new Promise((resolve) => {
                GM_download({
                    url: item.imageUrl,
                    name: filePath,
                    saveAs: false,
                    onload: () => {
                        resolve({ ok: true });
                    },
                    onerror: (err) => {
                        console.error(`下载失败 [${filePath}]:`, err);
                        resolve({ ok: false, reason: err && err.error ? err.error : '下载错误' });
                    },
                    ontimeout: () => {
                        console.error(`下载超时 [${filePath}]`);
                        resolve({ ok: false, reason: '下载超时' });
                    }
                });
            });

            if (result.ok) {
                successCount++;
            } else {
                statusEl.textContent = `下载失败 (${i + 1}/${data.length})，创建序号文件夹 [${seq}]...`;
                await createFallbackSeqFolder(seq, item.videoId, item.title, item.memberStatus, item.videoUrl, result.reason);
                failedItems.push({ ...item, seq });
            }

            // 适当间隔 250ms，避免并发过高导致浏览器下载队列阻塞
            await new Promise(r => setTimeout(r, 250));
        }

        btnEl.disabled = false;
        btnEl.style.opacity = '1';
        btnEl.style.cursor = 'pointer';

        if (failedItems.length > 0) {
            statusEl.textContent = `完成！成功 ${successCount} 个，失败 ${failedItems.length} 个（已建序号文件夹）`;
            const failSummary = failedItems
                .map(f => `【序号 ${f.seq}】${f.title}${f.memberStatus ? ` [${f.memberStatus}]` : ''}（ID：${f.videoId || '无'} | 链接：${f.videoUrl || '无'}）`)
                .join('\n');
            alert(`以下 ${failedItems.length} 个视频的封面下载失败（已使用纯序号创建对应文件夹）：\n\n${failSummary}`);
        } else {
            statusEl.textContent = `下载完成！全部 ${successCount} 个文件夹已保存`;
        }
    }

    // 创建页面悬浮控制面板
    function createFloatingPanel() {
        if (document.getElementById('yt-extractor-panel')) return;

        const panel = document.createElement('div');
        panel.id = 'yt-extractor-panel';
        Object.assign(panel.style, {
            position: 'fixed',
            bottom: '24px',
            right: '24px',
            zIndex: '99999',
            backgroundColor: '#1f1f1f',
            color: '#ffffff',
            padding: '12px 16px',
            borderRadius: '10px',
            boxShadow: '0 4px 16px rgba(0,0,0,0.4)',
            fontFamily: 'system-ui, -apple-system, sans-serif',
            fontSize: '13px',
            display: 'flex',
            flexDirection: 'column',
            gap: '8px',
            border: '1px solid #383838'
        });

        const statusText = document.createElement('div');
        statusText.textContent = 'YT 链接提取器就绪';
        statusText.style.fontWeight = '600';

        const btnGroup = document.createElement('div');
        btnGroup.style.display = 'flex';
        btnGroup.style.flexWrap = 'wrap';
        btnGroup.style.gap = '6px';

        const createBtn = (text, bg, onClick) => {
            const btn = document.createElement('button');
            btn.textContent = text;
            Object.assign(btn.style, {
                backgroundColor: bg,
                color: '#fff',
                border: 'none',
                borderRadius: '6px',
                padding: '6px 10px',
                cursor: 'pointer',
                fontSize: '12px',
                fontWeight: '500'
            });
            btn.onclick = onClick;
            return btn;
        };

        const btnExtract = createBtn('提取到控制台', '#cc0000', () => {
            const data = extractYouTubeItems();
            console.clear();
            console.log(`共提取到 ${data.length} 条视频数据：`);
            console.table(data);
            statusText.textContent = `已提取 ${data.length} 条 (详见 F12 控制台)`;
        });

        const btnCopy = createBtn('复制 JSON', '#3ea6ff', () => {
            const data = extractYouTubeItems();
            if (typeof GM_setClipboard !== 'undefined') {
                GM_setClipboard(JSON.stringify(data, null, 2));
            } else {
                navigator.clipboard.writeText(JSON.stringify(data, null, 2));
            }
            statusText.textContent = `已复制 ${data.length} 条 JSON 到剪贴板`;
        });

        const btnCsv = createBtn('导出 CSV', '#2ba640', () => {
            const data = extractYouTubeItems();
            downloadCSV(data);
            statusText.textContent = `已导出 ${data.length} 条为 CSV`;
        });

        const btnDownloadImgs = createBtn('按文件夹下载封面', '#ff8c00', () => {
            const data = extractYouTubeItems();
            downloadAllImages(data, statusText, btnDownloadImgs);
        });

        btnGroup.append(btnExtract, btnCopy, btnCsv, btnDownloadImgs);
        panel.append(statusText, btnGroup);
        document.body.appendChild(panel);
    }

    // 页面加载完成后挂载面板（兼容 YouTube SPA 路由切换）
    window.addEventListener('load', () => {
        setTimeout(createFloatingPanel, 1500);
    });
    document.addEventListener('yt-navigate-finish', () => {
        setTimeout(createFloatingPanel, 1000);
    });
})();
