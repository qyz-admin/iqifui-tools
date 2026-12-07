<# :
@echo off
chcp 65001 >nul
title 按视频ID自动归档移动文件
cd /d "%~dp0"

:: ============================================================================
:: 引导区：调用 PowerShell 执行下方多行脚本（无需单行转义，修改配置请往下看）
:: ============================================================================
powershell -NoProfile -ExecutionPolicy Bypass -Command "Invoke-Expression ((Get-Content -LiteralPath '%~f0' -Raw -Encoding UTF8))"
pause
goto :eof
#>

# ============================================================================
# 【手动配置区】可根据实际需求修改以下参数（修改时请保留单引号 ' '）
# ============================================================================

# 1. 目标文件夹的标识前缀（脚本会截取文件夹名中【最后一个】该前缀之后的内容作为ID）
$FolderIdPrefix = 'video='

# 2. 待移动文件名的标识分隔符（脚本会去掉文件扩展名后，截取【最后一个】该符号之后的内容作为ID）
$FileIdSeparator = ']'

# 3. 限制要处理的文件扩展名（留空 @() 表示处理所有文件；若只想移动特定格式可写为 @('.mp4', '.jpg', '.png')）
$AllowedExtensions = @()

# 4. 预览模式开关（$true = 仅模拟测试并打印结果，不实际移动文件；$false = 正式执行移动）
$DryRun = $false

# 5. 目标文件夹已存在同名文件时是否覆盖（$true = 强制覆盖；$false = 跳过不覆盖）
$OverwriteExisting = $true


# ============================================================================
# 【核心执行区】以下逻辑一般无需修改
# ============================================================================
$rootPath = (Get-Location).Path
$scriptName = [System.IO.Path]::GetFileName($MyInvocation.MyCommand.Name)

Write-Host "============================================================" -ForegroundColor Cyan
Write-Host " 当前工作目录 : $rootPath"
Write-Host " 文件夹前缀   : '$FolderIdPrefix'  |  文件分隔符 : '$FileIdSeparator'"
Write-Host " 运行模式     : $(if ($DryRun) { '【预览测试模式 - 不会实际移动】' } else { '【正式移动模式】' })"
Write-Host "============================================================`n" -ForegroundColor Cyan

# 第一步：扫描当前目录下的所有子文件夹，建立 [视频ID -> 文件夹完整路径] 映射表
$dirMap = @{}
$subDirs = Get-ChildItem -LiteralPath $rootPath -Directory

foreach ($dir in $subDirs) {
    $dirName = $dir.Name
    # 查找最后一个 $FolderIdPrefix 的位置（保留文件夹名中的点号，避免误截断）
    $idx = $dirName.LastIndexOf($FolderIdPrefix)
    if ($idx -ge 0) {
        $videoId = $dirName.Substring($idx + $FolderIdPrefix.Length).Trim()
        if ($videoId -ne '' -and -not $dirMap.ContainsKey($videoId)) {
            $dirMap[$videoId] = $dir.FullName
        }
    }
}

Write-Host "共扫描到 $($dirMap.Count) 个包含 '$FolderIdPrefix' 标识的子文件夹。`n" -ForegroundColor Yellow

# 第二步：扫描当前目录下的文件并逐一匹配移动
$movedCount = 0
$unmatchedCount = 0
$files = Get-ChildItem -LiteralPath $rootPath -File | Where-Object { $_.Name -ne $scriptName }

foreach ($file in $files) {
    # 如果设置了扩展名白名单，则过滤不在列表中的文件
    if ($AllowedExtensions.Count -gt 0 -and ($AllowedExtensions -notcontains $file.Extension.ToLower())) {
        continue
    }

    # 去掉文件扩展名（例如：0001_]7_Q-Vxv3vQ.mp4 -> 0001_]7_Q-Vxv3vQ）
    $baseName = [System.IO.Path]::GetFileNameWithoutExtension($file.Name)

    # 查找最后一个分隔符的位置
    $sepIdx = $baseName.LastIndexOf($FileIdSeparator)
    if ($sepIdx -lt 0) {
        $unmatchedCount++
        Write-Host "[跳过/无分隔符] $($file.Name)" -ForegroundColor DarkGray
        continue
    }

    # 截取最后一个分隔符之后的内容作为待匹配 ID
    $extractedId = $baseName.Substring($sepIdx + $FileIdSeparator.Length).Trim()

    if ($extractedId -ne '' -and $dirMap.ContainsKey($extractedId)) {
        $targetFolder = $dirMap[$extractedId]
        $targetFolderName = [System.IO.Path]::GetFileName($targetFolder)
        $destFilePath = Join-Path -Path $targetFolder -ChildPath $file.Name

        if ($DryRun) {
            $movedCount++
            Write-Host "[预览匹配] $($file.Name)  -->  $targetFolderName\" -ForegroundColor Green
        } else {
            if ((Test-Path -LiteralPath $destFilePath) -and (-not $OverwriteExisting)) {
                $unmatchedCount++
                Write-Host "[跳过/已存在] $($file.Name) 已存在于 $targetFolderName\" -ForegroundColor Yellow
            } else {
                try {
                    Move-Item -LiteralPath $file.FullName -Destination $targetFolder -Force:$OverwriteExisting -ErrorAction Stop
                    $movedCount++
                    Write-Host "[已移动] $($file.Name)  -->  $targetFolderName\" -ForegroundColor Green
                } catch {
                    $unmatchedCount++
                    Write-Host "[移动出错] $($file.Name) ：$($_.Exception.Message)" -ForegroundColor Red
                }
            }
        }
    } else {
        $unmatchedCount++
        Write-Host "[未匹配] $($file.Name)  (提取标识: '$extractedId')" -ForegroundColor Red
    }
}

Write-Host "`n============================================================" -ForegroundColor Cyan
Write-Host " 处理完成：成功 $(if ($DryRun) { '匹配' } else { '移动' }) $movedCount 个文件，未匹配或跳过 $unmatchedCount 个。" -ForegroundColor Cyan
Write-Host "============================================================" -ForegroundColor Cyan