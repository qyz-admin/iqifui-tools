// ==UserScript==
// @name         东方财富-隔夜单委托榜-2
// @namespace    https://github.com/qyz-admin/iqifui-tools
// @version      9.29.2
// @description  自动模拟滑动，优化延迟等待与懒加载防提前中断，导出 Excel 文件
// @author       iqifui
// @match        https://emrnweb.eastmoney.com/overnightorder/listrankpage*
// @updateURL    https://raw.githubusercontent.com/qyz-admin/iqifui-tools/main/scripts/eastmoney-graymarket-overnightorder-listrankpage.js
// @downloadURL  https://raw.githubusercontent.com/qyz-admin/iqifui-tools/main/scripts/eastmoney-graymarket-overnightorder-listrankpage.js
// @icon         https://www.eastmoney.com/favicon.ico
// @grant        none
// ==/UserScript==

(function() {
    'use strict';

    let isRunning = false;

    // ================== 0. 动态加载 SheetJS 库 ==================
    function ensureXLSXLoaded() {
        return new Promise((resolve, reject) => {
            if (window.XLSX) {
                resolve();
                return;
            }
            const script = document.createElement('script');
            script.src = "https://cdn.staticfile.net/xlsx/0.18.5/xlsx.full.min.js";
            script.onload = () => resolve();
            script.onerror = () => {
                const fallbackScript = document.createElement('script');
                fallbackScript.src = "https://unpkg.com/xlsx@0.18.5/dist/xlsx.full.min.js";
                fallbackScript.onload = () => resolve();
                fallbackScript.onerror = () => reject(new Error("SheetJS 库加载失败，请检查网络"));
                document.head.appendChild(fallbackScript);
            };
            document.head.appendChild(script);
        });
    }

    // ================== 1. 获取当前选中的日期 ==================
    function getSelectedDateInfo() {
        const dateNodes = document.querySelectorAll('div[data-focusable="true"]');
        let rawText = "";

        for (let node of dateNodes) {
            const text = node.innerText || "";
            if ((text.includes('周一') || text.includes('周二') || text.includes('周三') || text.includes('周四') || text.includes('周五')) &&
                (node.className.includes('r-9q1831') || node.querySelector('.r-wcx59t'))) {
                rawText = text.replace(/\n/g, ' ').trim();
                break;
            }
        }

        if (!rawText) return { date: "未知日期", weekday: "未知" };

        const weekdayMatch = rawText.match(/周[一二三四五]/);
        const weekday = weekdayMatch ? weekdayMatch[0] : "未知";

        const dateMatch = rawText.match(/(\d{2})[-/.](\d{2})/);
        let dateStr = "未知日期";

        if (dateMatch) {
            const currentYear = new Date().getFullYear();
            dateStr = `${currentYear}/${dateMatch[1]}/${dateMatch[2]}`;
        }

        return { date: dateStr, weekday: weekday };
    }

    // ================== 2. 数值与单位清洗 ==================
    function parseValue(valStr) {
        if (!valStr || valStr === '-' || valStr === '--') return null;
        let str = valStr.toString().trim().replace(/,/g, '');

        if (str.endsWith('%')) {
            let num = parseFloat(str.replace('%', ''));
            return isNaN(num) ? valStr : num / 100;
        }

        let multiplier = 1;
        if (str.endsWith('万')) {
            multiplier = 10000;
            str = str.replace('万', '');
        } else if (str.endsWith('亿')) {
            multiplier = 100000000;
            str = str.replace('亿', '');
        } else if (str.endsWith('手')) {
            str = str.replace('手', '');
        }

        let num = parseFloat(str);
        return isNaN(num) ? valStr : num * multiplier;
    }

    // ================== 3. 解析并清洗表格数据 ==================
    function parseAndCleanData() {
        const { date, weekday } = getSelectedDateInfo();
        const leftItems = Array.from(document.querySelectorAll('div[style*="width: 80px"][style*="height: 54px"]'));
        const rightRows = Array.from(document.querySelectorAll('div[style*="height: 54px"][style*="padding-top: 20px"]'));

        const rows = [];
        const count = Math.min(leftItems.length, rightRows.length);

        for (let i = 0; i < count; i++) {
            const leftEl = leftItems[i];
            const rightEl = rightRows[i];

            const nameEl = leftEl.querySelector('span');
            const codeEl = leftEl.querySelector('div[style*="font-family"] + div');

            const stockName = nameEl ? nameEl.innerText.trim() : '';
            const stockCode = codeEl ? codeEl.innerText.trim() : '';

            const cells = Array.from(rightEl.querySelectorAll('div.r-obd0qt')).map(cell => cell.innerText.trim());

            rows.push({
                "股票名称": stockName,
                "股票代码": stockCode,
                "最新价": cells[0],
                "涨跌幅": cells[1],
                "隔夜委托量": cells[2],
                "隔夜委托额": cells[3],
                "今昨隔夜委比": cells[4],
                "总手": cells[5],
                "成交额": cells[6],
                "主力净流入": cells[7],
                "流通市值": cells[8],
                              //  "最新价": parseValue(cells[0]),
               // "涨跌幅": parseValue(cells[1]),
              //  "隔夜委托量": parseValue(cells[2]),
              //  "隔夜委托额": parseValue(cells[3]),
              //  "今昨隔夜委比": parseValue(cells[4]),
              //  "总手": parseValue(cells[5]),
              //  "成交额": parseValue(cells[6]),
             //   "主力净流入": parseValue(cells[7]),
             //   "流通市值": parseValue(cells[8]),
                "日期": date,
                "星期几": weekday
            });
        }

        return rows;
    }

    // ================== 4. 导出为 Excel (.xlsx) 文件 ==================
    function exportToExcel(dataList, fileName) {
        if (!dataList || dataList.length === 0) {
            alert("没有数据可导出！");
            return;
        }

        const worksheet = XLSX.utils.json_to_sheet(dataList);
        const range = XLSX.utils.decode_range(worksheet['!ref']);

        for (let R = range.s.r + 1; R <= range.e.r; ++R) {
            let codeCell = worksheet[XLSX.utils.encode_cell({ r: R, c: 0 })];
            if (codeCell) codeCell.z = '@';

            let pctCell1 = worksheet[XLSX.utils.encode_cell({ r: R, c: 3 })];
            if (pctCell1 && typeof pctCell1.v === 'number') pctCell1.z = '0.00%';

            let pctCell2 = worksheet[XLSX.utils.encode_cell({ r: R, c: 6 })];
            if (pctCell2 && typeof pctCell2.v === 'number') pctCell2.z = '0.00%';
        }

        worksheet['!cols'] = [
            { wch: 12 }, { wch: 12 }, { wch: 10 }, { wch: 10 },
            { wch: 14 }, { wch: 14 }, { wch: 14 }, { wch: 12 },
            { wch: 15 }, { wch: 15 }, { wch: 15 }, { wch: 14 }, { wch: 10 }
        ];

        const workbook = XLSX.utils.book_new();
        XLSX.utils.book_append_sheet(workbook, worksheet, "隔夜单委托榜");
        XLSX.writeFile(workbook, fileName);
    }

    // Helper: 智能定位滚动容器
    function getScrollContainer() {
        const scrollContainers = Array.from(document.querySelectorAll('div')).filter(el => {
            const style = window.getComputedStyle(el);
            const overflowY = style.overflowY;
            return (overflowY === 'auto' || overflowY === 'scroll') && el.scrollHeight > el.clientHeight;
        });
        return scrollContainers.length > 0 ? scrollContainers[0] : window;
    }

    // ================== 5. 主抓取流程控制 (防误中断与加速优化) ==================
    async function startScrapingFlow(statusText, startBtn, exportBtn) {
        try {
            statusText.innerText = "⏳ 正在初始化 Excel 导出组件...";
            await ensureXLSXLoaded();
        } catch (err) {
            alert("加载 Excel 导出组件失败，请检查网络！");
            isRunning = false;
            startBtn.style.display = "block";
            exportBtn.style.display = "none";
            return;
        }

        const target = getScrollContainer();
        let noChangeCount = 0;
        let lastItemCount = 0;
        let lastScrollTop = -1;

        // 基础间隔 800ms（响应更快），当触发探底重试时会自动延长
        const baseDelay = 800;

        while (isRunning && noChangeCount < 9) { // 提高到 4 次探底确认
            const getScrollPos = () => target === window ? window.scrollY : target.scrollTop;
            const getScrollHeight = () => target === window ? document.body.scrollHeight : target.scrollHeight;

            const currentScrollTop = getScrollPos();
            const currentHeight = getScrollHeight();
            const currentItemCount = document.querySelectorAll('div[style*="width: 80px"][style*="height: 54px"]').length;

            statusText.innerText = `⏳ 正在抓取数据... (已加载 ${currentItemCount} 条)`;

            // 智能下翻计算：按窗口或容器高度的 85% 下翻，避免滚过头
            const step = target === window ? Math.floor(window.innerHeight * 0.85) : Math.floor(target.clientHeight * 0.85);

            if (target === window) {
                window.scrollBy(0, step || 600);
            } else {
                target.scrollTop += (step || 600);
            }

            // 额外给一次微小滚动并触发 Event，强制唤醒页面的 Scroll Listener / IntersectionObserver
            await new Promise(r => setTimeout(r, 100));
            if (target !== window) target.scrollTop += 5;
            target.dispatchEvent(new Event('scroll'));

            // 探底判断：如果数据量和滚动距离都没有发生变化
            const isPosStuck = Math.abs(getScrollPos() - currentScrollTop) < 5;
            const isDataStuck = (currentItemCount === lastItemCount);

            if (isPosStuck && isDataStuck) {
                noChangeCount++;
                // 遇到可能触底/接口延迟时，指数级延长等待时间：1.2s, 1.8s, 2.5s
                const retryDelay = baseDelay + (noChangeCount * 600);
                statusText.innerText = `⏳ 等待网络/数据加载... (探底重试 ${noChangeCount}/4)`;
                await new Promise(r => setTimeout(r, retryDelay));
            } else {
                noChangeCount = 0; // 一旦有新数据或距离发生变化，重置探底计数
                lastItemCount = currentItemCount;
                lastScrollTop = getScrollPos();
                await new Promise(r => setTimeout(r, baseDelay));
            }
        }

        // 退出循环后导出
        statusText.innerText = "⏳ 正在生成 Excel (.xlsx) 文件...";

        const data = parseAndCleanData();
        if (data.length > 0) {
            const dateInfo = getSelectedDateInfo();
            const dateStr = `${dateInfo.date}_${dateInfo.weekday}`;
            exportToExcel(data, `东方财富隔夜单委托榜_${dateStr}.xlsx`);
            statusText.innerText = `✅ 完成! 已导出 ${data.length} 条数据 (.xlsx)`;
        } else {
            statusText.innerText = "⚠️ 未抓取到数据！";
        }

        isRunning = false;
        startBtn.style.display = "block";
        exportBtn.style.display = "none";
    }

    // ================== 6. 创建网页悬浮控制面板 ==================
    function createControlPanel() {
        if (document.getElementById("tm-scroll-panel")) return;

        const panel = document.createElement("div");
        panel.id = "tm-scroll-panel";
        panel.style.cssText = `
            position: fixed; bottom: 30px; right: 35px; z-index: 999999;
            background: #ffffff; padding: 12px; border-radius: 12px;
            box-shadow: 0 4px 16px rgba(0,0,0,0.15); display: flex; flex-direction: column;
            gap: 12px; font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto;
        `;

        const statusText = document.createElement("div");
        statusText.id = "tm-status-text";
        statusText.innerText = "📊 隔夜单 Excel 导出已就绪 (已抓 0 条)";
        statusText.style.cssText = "font-size: 14px; color: #333; font-weight: bold; text-align: center;";
        panel.appendChild(statusText);

        const startBtn = document.createElement("button");
        startBtn.innerText = "▶ 启动自动抓取";
        startBtn.style.cssText = `
            padding: 8px 16px; background-color: #1890ff; color: white;
            border: none; border-radius: 6px; cursor: pointer; font-weight: bold; transition: 0.3s;
        `;

        const exportBtn = document.createElement("button");
        exportBtn.innerText = "⏹️ 强制停止并导出 Excel";
        exportBtn.style.cssText = `
            padding: 8px 16px; background-color: #ff4d4f; color: white;
            border: none; border-radius: 6px; cursor: pointer; font-weight: bold; display: none;
        `;

        startBtn.onclick = async () => {
            if (isRunning) return;
            isRunning = true;
            startBtn.style.display = "none";
            exportBtn.style.display = "block";
            startScrapingFlow(statusText, startBtn, exportBtn);
        };

        exportBtn.onclick = () => {
            if (!isRunning) return;
            isRunning = false;
            statusText.innerText = "⏳ 正在中断并生成 Excel...";
        };

        panel.appendChild(startBtn);
        panel.appendChild(exportBtn);
        document.body.appendChild(panel);
    }

    setTimeout(createControlPanel, 1000);

})();
