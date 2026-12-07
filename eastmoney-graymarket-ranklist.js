// ==UserScript==
// @name         东方财富-暗盘数据-1
// @namespace    https://github.com/qyz-admin/iqifui-tools
// @version      9.29.1
// @description  模拟移动端 App 手指滑动，触发无限滚动加载，并自动清洗数据分列导出为真正的 Excel (.xlsx) 文件
// @author       iqifui
// @match        https://emrnweb.eastmoney.com/graymarket/home
// @match        https://emrnweb.eastmoney.com/graymarket/ranklist
// @updateURL    https://raw.githubusercontent.com/qyz-admin/iqifui-tools/main/scripts/eastmoney-graymarket-ranklist.js
// @downloadURL  https://raw.githubusercontent.com/qyz-admin/iqifui-tools/main/scripts/eastmoney-graymarket-ranklist.js
// @icon         https://www.eastmoney.com/favicon.ico
// @grant        none
// @require      https://cdn.jsdelivr.net/npm/xlsx@0.18.5/dist/xlsx.full.min.js
// @run-at       document-end
// ==/UserScript==

(function() {
    'use strict';

    // ================== 配置参数 ==================
    const CONFIG = {
        // 数据左侧行选择器（股票名称和代码所在的左容器）
        ROW_SELECTOR: '.css-1dbjc4n.r-1loqt21.r-1777fci.r-1otgn73.r-b8lwoo',
        // 数据右侧行选择器（最新价、涨幅等数据所在的右容器）
        RIGHT_ROW_SELECTOR: '.css-1dbjc4n.r-1loqt21.r-18u37iz.r-1otgn73',
        // 每次滑动间隔（毫秒）
        SCROLL_INTERVAL: 1000,
        // 最大滑动次数
        MAX_SCROLLS: 250,
        // 是否启用详细的控制台日志
        VERBOSE: true,
    };

    // 等待函数
    const wait = (ms) => new Promise(r => setTimeout(r, ms));
    // 日志输出
    const log = (...args) => CONFIG.VERBOSE && console.log(...args);

    // 全局数据存储（用 Map 结构靠"股票代码"作为 Key 自动去重）
    const finalDataMap = new Map();
    let isRunning = false; // 运行状态锁

    // ================== 创建网页悬浮控制面板 ==================
    function createControlPanel() {
        const panel = document.createElement("div");
        panel.id = "tm-scroll-panel";
        panel.style.cssText = `
            position: fixed; bottom: 30px; right: 35px; z-index: 999999;
            background: #ffffff; padding: 12px; border-radius: 12px;
            box-shadow: 0 4px 16px rgba(0,0,0,0.15); display: flex; flex-direction: column;
            gap: 15px; font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto;
        `;

        const statusText = document.createElement("div");
        statusText.id = "tm-status-text";
        statusText.innerText = "📊 暗盘数据 导出已就绪 (已抓 0 条)";
        statusText.style.cssText = "font-size: 15px; color: #333; font-weight: bold; text-align: center;";
        panel.appendChild(statusText);

        const startBtn = document.createElement("button");
        startBtn.innerText = "▶ 启动自动抓取";
        startBtn.style.cssText = `
            padding: 8px 16px; background-color: #1890ff; color: white;
            border: none; border-radius: 6px; cursor: pointer; font-weight: bold; transition: 0.3s;
        `;

        const exportBtn = document.createElement("button");
        exportBtn.innerText = "⏹️ 强制停止并导出";
        exportBtn.style.cssText = `
            padding: 8px 16px; background-color: #ff4d4f; color: white;
            border: none; border-radius: 6px; cursor: pointer; font-weight: bold; display: none;
        `;

        startBtn.onclick = async () => {
            if (isRunning) return;
            isRunning = true;
            startBtn.style.display = "none";
            exportBtn.style.display = "block";
            // 异步触发主循环逻辑
            startScrapingFlow(statusText, startBtn, exportBtn);
        };

        exportBtn.onclick = () => {
            if (!isRunning) return;
            isRunning = false; // 打断循环触发尾部导出
            statusText.innerText = "⏳ 正在中断并生成 Excel...";
        };

        panel.appendChild(startBtn);
        panel.appendChild(exportBtn);
        document.body.appendChild(panel);
    }

    // ================== 获取实际滚动容器（支持深层查找） ==================
    function getScrollContainer() {
        const candidates = [
            ...document.querySelectorAll('.scroll-view, .scroller, .list-view, .content, .main-content, .list-container'),
            ...document.querySelectorAll('[style*="overflow: auto"], [style*="overflow-y: auto"]'),
            document.querySelector('.css-1dbjc4n.r-ry3cjt')
        ].filter(Boolean);

        for (let el of candidates) {
            if (el.scrollHeight > el.clientHeight) return el;
        }

        const sampleRow = document.querySelector(CONFIG.ROW_SELECTOR);
        if (sampleRow) {
            let parent = sampleRow.parentElement;
            while (parent && parent !== document.body) {
                const style = getComputedStyle(parent);
                if ((style.overflowY === 'auto' || style.overflowY === 'scroll') && parent.scrollHeight > parent.clientHeight) {
                    return parent;
                }
                parent = parent.parentElement;
            }
        }
        return document.scrollingElement || window;
    }

    // ================== 数据增量提取函数 (行业与概念精准分列版) ==================
    function extractVisibleRows(statusTextEl) {
        const leftRows = document.querySelectorAll(CONFIG.ROW_SELECTOR);
        const rightRows = document.querySelectorAll(CONFIG.RIGHT_ROW_SELECTOR);
        let addedInThisStep = 0;

        const rightRowsArr = Array.from(rightRows);

        for (const leftRow of leftRows) {
            try {
                const nameEl = leftRow.querySelector('.css-76zvg2.r-1khnkhu');
                const codeEl = leftRow.querySelector('.css-76zvg2.r-cc4kyd.r-1enofrn');
                if (!nameEl || !codeEl) continue;

                const name = nameEl.innerText.trim();
                const code = codeEl.innerText.trim();

                if (finalDataMap.has(code)) continue;

                // 1. 解析左侧容器内的行业板块与概念板块
                const tagElements = leftRow.querySelectorAll('.r-18u37iz .css-76zvg2, .r-z46vlx .css-76zvg2');
                const tagsArray = Array.from(tagElements).map(el => el.innerText.trim()).filter(Boolean);

                // 兼容逻辑：优先从抓取到的标签数组里按顺序分离
                const industryBlock = tagsArray[3] || '无';
                const conceptBlock = tagsArray[4] || '无';

                // 2. 基于绝对垂直高度位置，配对右侧数据
                const leftRect = leftRow.getBoundingClientRect();
                const matchedRightRow = rightRowsArr.find(rightRow => {
                    const rightRect = rightRow.getBoundingClientRect();
                    return Math.abs(leftRect.top - rightRect.top) < 4;
                });

                if (!matchedRightRow) continue;

                // 3. 深度提取右侧所有列数值（穿透多层 div/span 嵌套）
                const cells = matchedRightRow.querySelectorAll('.css-1dbjc4n.r-obd0qt');
                const values = Array.from(cells).map(cell => {
                    return cell.innerText ? cell.innerText.trim() : '';
                });

                // 准确组合存入全局 Map
                finalDataMap.set(code, {
                    "名称": name,
                    "代码": code,
                    "行业板块": industryBlock,
                    "概念板块": conceptBlock,
                    "最新价": values[0] || '',
                    "涨幅": values[1] || '',
                    "暗盘资金": values[2] || '',
                    "明盘资金": values[3] || '',
                    "主力净流入": values[4] || '',
                    "暗盘活跃度": values[5] || '',
                    "领涨股": values[6] || '',
                });
                addedInThisStep++;
                if(statusTextEl) {
                    statusTextEl.innerText = `⏳ 正在抓取中 (已去重: ${finalDataMap.size} 条)`;
                }
            } catch(e) { /* 忽略个别行解析错误 */ }
        }
        return addedInThisStep;
    }

    // ================== 模拟触摸滚动 ==================
    async function simulateSwipe(scrollContainer, isWindow) {
        let targetTop = isWindow
            ? document.body.scrollHeight - window.innerHeight
            : scrollContainer.scrollHeight - scrollContainer.clientHeight;

        const targetEl = isWindow ? document.body : scrollContainer;
        const rect = targetEl.getBoundingClientRect();
        const startY = rect.height * 0.8;
        const endY = rect.height * 0.2;

        const touchStart = new Touch({
            identifier: Date.now(), target: targetEl,
            clientX: rect.width / 2, clientY: startY,
            screenX: rect.width / 2, screenY: startY,
            pageX: rect.width / 2, pageY: startY,
        });

        targetEl.dispatchEvent(new TouchEvent('touchstart', {
            touches: [touchStart], targetTouches: [touchStart], changedTouches: [touchStart],
            bubbles: true, cancelable: true,
        }));

        await wait(30);

        for (let step = 0; step < 5; step++) {
            const currentY = startY - (startY - endY) * (step + 1) / 5;
            const moveTouch = new Touch({
                identifier: touchStart.identifier, target: targetEl,
                clientX: rect.width / 2, clientY: currentY,
                screenX: rect.width / 2, screenY: currentY,
                pageX: rect.width / 2, pageY: currentY,
            });
            targetEl.dispatchEvent(new TouchEvent('touchmove', {
                touches: [moveTouch], targetTouches: [moveTouch], changedTouches: [moveTouch],
                bubbles: true, cancelable: true,
            }));
            await wait(15);
        }

        const touchEnd = new Touch({
            identifier: touchStart.identifier, target: targetEl,
            clientX: rect.width / 2, clientY: endY,
        });

        targetEl.dispatchEvent(new TouchEvent('touchend', {
            touches: [], targetTouches: [], changedTouches: [touchEnd],
            bubbles: true, cancelable: true,
        }));

        targetEl.dispatchEvent(new Event('scroll', { bubbles: true }));

        if (isWindow) {
            window.scrollTo(0, targetTop);
        } else if (scrollContainer.scrollTop < targetTop) {
            scrollContainer.scrollTop = targetTop;
            scrollContainer.dispatchEvent(new Event('scroll', { bubbles: true }));
        }
    }

    // ================== 主自动化流程控制 ==================
    async function startScrapingFlow(statusText, startBtn, exportBtn) {
        const scrollContainer = getScrollContainer();
        const isWindow = scrollContainer === window || scrollContainer === document.scrollingElement;
        log('锁定滚动容器:', isWindow ? 'window/document' : scrollContainer);

        let stableCount = 0;
        let lastTotalSize = 0;

        for (let i = 0; i < CONFIG.MAX_SCROLLS; i++) {
            if (!isRunning) break; // 被人工点击【强制停止】则提前中断

            const newAdded = extractVisibleRows(statusText);
            const currentTotalSize = finalDataMap.size;

            log(`第 ${i+1} 次模拟滑动，当前已收集: ${currentTotalSize} 条`);

            if (currentTotalSize === lastTotalSize) {
                stableCount++;
                if (stableCount >= 6) { // 连续 6 次行数没有增长，判定到页尾
                    log('检测到数据行数已稳定不再增加，自动终止。');
                    break;
                }
            } else {
                stableCount = 0;
            }
            lastTotalSize = currentTotalSize;

            await simulateSwipe(scrollContainer, isWindow);
            await wait(CONFIG.SCROLL_INTERVAL);
        }

        // 最终收尾扫一遍
        extractVisibleRows(statusText);

        // 执行导出逻辑
        exportToExcel();

        // 恢复按钮状态面板
        isRunning = false;
        startBtn.style.display = "block";
        exportBtn.style.display = "none";
        statusText.innerText = `🎉 成功导出 ${finalDataMap.size} 条数据！`;
    }


//-------------------------------------

// ================== 精准提取二级导航文本 (精确匹配版) ==================
function getSecondaryTabTitle() {
    // 1. 过滤出文本为“行业板块”或“概念板块”的节点
    const tabCandidates = Array.from(document.querySelectorAll('.css-76zvg2')).filter(el => {
        const text = el.innerText ? el.innerText.trim() : '';
        return text === '行业板块' || text === '概念板块';
    });

    // 2. 策略一：检查文本节点自身是否含有激活态类名 (r-1khnkhu 或 r-majxgm)
    for (let el of tabCandidates) {
        if (el.classList.contains('r-1khnkhu') || el.classList.contains('r-majxgm')) {
            return el.innerText.trim();
        }
    }

    // 3. 策略二（兜底）：检查父节点是否包含激活态背景类名 (r-14lw9ot 或 r-cdmcib)
    for (let el of tabCandidates) {
        const parent = el.parentElement;
        if (parent && (parent.classList.contains('r-14lw9ot') || parent.classList.contains('r-cdmcib'))) {
            return el.innerText.trim();
        }
    }

    // 4. 默认降级返回值
    return '行业板块';
}

    // ================== 精准生成 Excel 文件名 ==================
    function getExportFileName() {
        let primaryText = '个股'; // 默认降级为个股

        // 查找所有带高亮样式的文本节点
        const activeNodes = document.querySelectorAll('.css-76zvg2.r-1khnkhu');
        for (let node of activeNodes) {
            const txt = node.innerText.trim();
            // 排除日期时间类文本（如 08-10），只锁定导航关键词
            if (txt === '个股' || txt === '板块') {
                primaryText = txt;
                break;
            }
        }

        let fileName = `东方财富暗盘_${primaryText}`;

        // 如果是一级导航“板块”，拼接二级导航
        if (primaryText === '板块') {
            const subTitle = getSecondaryTabTitle();
            fileName += `_${subTitle}`;
        }


        // 查找包含选中状态类名的容器
        let dayOfWeek = '';
        let timeStamp = '';
        const selectedItem = document.querySelector('.css-1dbjc4n.r-9q1831.r-1f0042m.r-1loqt21.r-13awgt0.r-eqz5dr.r-1iud8zs.r-1777fci.r-13hce6t.r-1d4mawv.r-1otgn73');

        if (selectedItem) {
            // 获取容器内的两个文字节点
            const textElements = selectedItem.querySelectorAll('.css-76zvg2');

                  dayOfWeek = textElements[0]?.innerText.trim(); // 周几 (例如: "周四")
                  timeStamp = textElements[1]?.innerText.trim();      // 日期 (例如: "08-13")

            console.log({ dayOfWeek, timeStamp });
        } else {
                  timeStamp = new Date().toISOString().slice(0, 10).replace(/-/g, '');
        }

        return `${fileName}_${timeStamp}.xlsx`;
    }
//-------------------------------------


    // ================== 调用 SheetJS 核心导出 Excel 文件 ==================
    function exportToExcel() {
        const stockData = Array.from(finalDataMap.values());
        if (stockData.length === 0) {
            alert('未成功采集到有效数据，无法完成导出。');
            return;
        }

        if (typeof XLSX === 'undefined') {
            alert('SheetJS 引擎未成功加载，数据已转储控制台，请按 F12 复制！');
            console.table(stockData);
            return;
        }

        // 生成 Worksheet
        const worksheet = XLSX.utils.json_to_sheet(stockData);

        // 强制格式转化：防止股票代码前导 0 被丢弃
        const range = XLSX.utils.decode_range(worksheet['!ref']);
        for (let R = range.s.r + 1; R <= range.e.r; ++R) {
            const codeCellRef = XLSX.utils.encode_cell({ r: R, c: 1 });
            if (worksheet[codeCellRef]) {
                worksheet[codeCellRef].t = 's'; // 声明类型为 string
                worksheet[codeCellRef].z = '@';   // 强制文本样式格式
            }
        }

        // 设置规整的列宽
        worksheet['!cols'] = [
            { wch: 14 }, // 名称
            { wch: 10 }, // 代码
            { wch: 16 }, // 行业板块
            { wch: 16 }, // 概念板块
            { wch: 10 }, // 最新价
            { wch: 10 }, // 涨幅
            { wch: 14 }, // 暗盘资金
            { wch: 14 }, // 明盘资金
            { wch: 14 }, // 主力净流入
            { wch: 14 }, // 暗盘活跃度
            { wch: 14 }  // 领涨股
        ];

        // 绑定工作簿并下载
        const workbook = XLSX.utils.book_new();
        XLSX.utils.book_append_sheet(workbook, worksheet, "暗盘数据明细");

      //  const timeStamp = new Date().toISOString().slice(0, 10).replace(/-/g, '');
      //  XLSX.writeFile(workbook, `东方财富暗盘股票数据_${timeStamp}.xlsx`);
      //  log(`Excel 导出完毕：东方财富暗盘股票数据_${timeStamp}.xlsx`);

        // 使用动态生成的文件名
        const fileName = getExportFileName();
        XLSX.writeFile(workbook, fileName);
        log(`Excel 导出完毕：${fileName}`);
    }

    // ================== 初始化脚本入口 ==================
    // 延迟 1.5 秒等页面骨架渲染后再挂载悬浮面板
    setTimeout(createControlPanel, 1500);

})();
