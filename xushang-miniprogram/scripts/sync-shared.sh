#!/usr/bin/env bash
# 把 cloudfunctions/_shared 下的规则引擎/安全模块同步拷贝到各自依赖它们的云函数目录。
#
# 背景：微信云开发的每个云函数目录都是独立打包上传的，不支持 require 到
# 云函数目录之外的代码。为了避免维护多份逻辑不一致的规则引擎，本仓库把
# cloudfunctions/_shared/ 当作唯一真源，实际依赖它的云函数各自保留一份
# 由本脚本生成的拷贝。修改 _shared 下的文件后，务必重新运行本脚本，
# 并把拷贝一起提交。
set -euo pipefail

cd "$(dirname "$0")/.."

SRC_DIR="cloudfunctions/_shared"

# 目标云函数目录 -> 需要的共享文件
declare -A TARGETS=(
  [cloudfunctions/submitInterruption]="ruleEngine.js safety.js"
  [cloudfunctions/confirmReasonAndGenerate]="ruleEngine.js"
  [cloudfunctions/adjustRecoveryAction]="ruleEngine.js"
)

for dir in "${!TARGETS[@]}"; do
  mkdir -p "$dir"
  for file in ${TARGETS[$dir]}; do
    cp "$SRC_DIR/$file" "$dir/$file"
    echo "synced $SRC_DIR/$file -> $dir/$file"
  done
done
