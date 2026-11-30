<?php

namespace Controllers;

use Framework\ControllerInterface;
use Framework\Responses\ResponseInterface;
use Framework\ServiceContainer;
use Models\Repository;
use Utils\NotePayload;
use function Framework\data;

class NotesGetController implements ControllerInterface
{
	/**
	 * GET /api/notes（refinements-v0.1.3 R8）
	 *
	 * 全量返回裸数组（data() envelope，不走 success 包裹），按 created_at DESC
	 * 排序（Repository 追加 id DESC 兜底保证同秒插入顺序稳定）；搜索 / 视图切换
	 * 全部由前端完成，与服务端待办接口同一口径。
	 */
	public function __invoke(array $input): ResponseInterface
	{
		$repository = ServiceContainer::get(Repository::class);

		$notes = array_map(
			[NotePayload::class, 'formatNote'],
			$repository->getNotes()
		);

		return data($notes);
	}
}
