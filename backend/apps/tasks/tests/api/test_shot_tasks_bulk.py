from decimal import Decimal
from http import HTTPStatus
import json

import pytest

from apps.chat.models import Message
from apps.tasks.models import ShotTask, Task


pytestmark = pytest.mark.django_db


def _post_json(client, path, payload):
    return client.post(path, data=json.dumps(payload), content_type="application/json")


def _url(project):
    return f"/api/v1/projects/{project.id}/shot-tasks/bulk/"


@pytest.fixture
def member_project(auth_user, project_factory, project_membership_factory):
    """A project where the logged-in user is a coordinator (can create tasks)."""
    project = project_factory()
    project_membership_factory(user=auth_user, project=project)
    return project


class TestBulkPlaceTasks:
    def test_places_an_existing_task_on_several_shots(
        self, auth_client, member_project, shot_factory, task_factory
    ):
        shots = [shot_factory(project=member_project) for _ in range(3)]
        task = task_factory(project=member_project)

        response = _post_json(
            auth_client,
            _url(member_project),
            {"shot_ids": [shot.id for shot in shots], "tasks": [{"task_id": task.id}]},
        )

        assert response.status_code == HTTPStatus.CREATED, response.content
        body = response.json()
        assert body["shot_tasks_created"] == 3
        assert body["tasks_created"] == 0
        assert body["skipped"] == []
        assert ShotTask.objects.filter(task=task).count() == 3

    def test_creates_a_new_task_once_and_shares_it(
        self, auth_client, member_project, shot_factory
    ):
        shots = [shot_factory(project=member_project) for _ in range(2)]
        task_type = member_project.company.task_types.first()

        response = _post_json(
            auth_client,
            _url(member_project),
            {
                "shot_ids": [shot.id for shot in shots],
                "tasks": [{"name": "Замена неба", "type_id": task_type.id}],
            },
        )

        assert response.status_code == HTTPStatus.CREATED, response.content
        assert response.json()["tasks_created"] == 1
        assert (
            Task.objects.filter(project=member_project, name="Замена неба").count() == 1
        )
        assert ShotTask.objects.filter(task__name="Замена неба").count() == 2

    def test_several_tasks_on_several_shots(
        self, auth_client, member_project, shot_factory, task_factory
    ):
        shots = [shot_factory(project=member_project) for _ in range(2)]
        first = task_factory(project=member_project)
        second = task_factory(project=member_project)

        response = _post_json(
            auth_client,
            _url(member_project),
            {
                "shot_ids": [shot.id for shot in shots],
                "tasks": [{"task_id": first.id}, {"task_id": second.id}],
            },
        )

        assert response.status_code == HTTPStatus.CREATED, response.content
        assert response.json()["shot_tasks_created"] == 4
        assert ShotTask.objects.count() == 4

    def test_duplicate_shot_ids_are_processed_once(
        self, auth_client, member_project, shot_factory, task_factory
    ):
        shot = shot_factory(project=member_project)
        task = task_factory(project=member_project)

        response = _post_json(
            auth_client,
            _url(member_project),
            {"shot_ids": [shot.id, shot.id], "tasks": [{"task_id": task.id}]},
        )

        assert response.status_code == HTTPStatus.CREATED, response.content
        assert response.json()["shot_tasks_created"] == 1
        assert ShotTask.objects.count() == 1

    def test_applies_the_shared_tracking_fields(
        self, auth_client, auth_user, member_project, shot_factory, task_factory
    ):
        shots = [shot_factory(project=member_project) for _ in range(2)]
        task = task_factory(project=member_project)
        in_progress = member_project.company.task_statuses.get(name="В работе")

        response = _post_json(
            auth_client,
            _url(member_project),
            {
                "shot_ids": [shot.id for shot in shots],
                "tasks": [{"task_id": task.id}],
                "status_id": in_progress.id,
                "assignee_id": auth_user.id,
                "estimated_hours": 4.5,
            },
        )

        assert response.status_code == HTTPStatus.CREATED, response.content
        for shot_task in ShotTask.objects.filter(task=task):
            assert shot_task.status_id == in_progress.id
            assert shot_task.assignee_id == auth_user.id
            assert shot_task.estimated_hours == Decimal("4.50")

    def test_defaults_to_the_company_default_status(
        self, auth_client, member_project, shot_factory, task_factory
    ):
        shot = shot_factory(project=member_project)
        task = task_factory(project=member_project)
        default = member_project.company.task_statuses.get(is_default=True)

        response = _post_json(
            auth_client,
            _url(member_project),
            {"shot_ids": [shot.id], "tasks": [{"task_id": task.id}]},
        )

        assert response.status_code == HTTPStatus.CREATED, response.content
        assert ShotTask.objects.get().status_id == default.id

    def test_skips_tasks_already_on_a_shot(
        self, auth_client, member_project, shot_factory, task_factory, shot_task_factory
    ):
        already = shot_factory(project=member_project)
        fresh = shot_factory(project=member_project)
        task = task_factory(project=member_project)
        shot_task_factory(shot=already, task=task)

        response = _post_json(
            auth_client,
            _url(member_project),
            {"shot_ids": [already.id, fresh.id], "tasks": [{"task_id": task.id}]},
        )

        assert response.status_code == HTTPStatus.CREATED, response.content
        body = response.json()
        assert body["shot_tasks_created"] == 1
        assert len(body["skipped"]) == 1
        skipped = body["skipped"][0]
        assert skipped["shot_id"] == already.id
        assert skipped["task_id"] == task.id
        assert skipped["task_code"] == task.code
        assert skipped["task_name"] == task.name
        assert ShotTask.objects.filter(task=task).count() == 2

    def test_records_a_chat_event_per_placement(
        self, auth_client, member_project, shot_factory, task_factory
    ):
        shots = [shot_factory(project=member_project) for _ in range(3)]
        task = task_factory(project=member_project)

        response = _post_json(
            auth_client,
            _url(member_project),
            {"shot_ids": [shot.id for shot in shots], "tasks": [{"task_id": task.id}]},
        )

        assert response.status_code == HTTPStatus.CREATED, response.content
        assert (
            Message.objects.filter(
                shot__in=shots, event=Message.Event.TASK_ADDED
            ).count()
            == 3
        )


class TestBulkValidation:
    def test_a_task_of_another_project_is_rejected(
        self, auth_client, member_project, shot_factory, task_factory
    ):
        shot = shot_factory(project=member_project)
        foreign = task_factory()
        task_type = member_project.company.task_types.first()

        response = _post_json(
            auth_client,
            _url(member_project),
            {
                "shot_ids": [shot.id],
                "tasks": [
                    {"task_id": foreign.id},
                    {"name": "Новая", "type_id": task_type.id},
                ],
            },
        )

        assert response.status_code == HTTPStatus.BAD_REQUEST
        assert not ShotTask.objects.exists()
        # Nothing was written, not even the valid new task.
        assert not Task.objects.filter(project=member_project, name="Новая").exists()

    def test_an_unknown_task_is_rejected(
        self, auth_client, member_project, shot_factory
    ):
        shot = shot_factory(project=member_project)

        response = _post_json(
            auth_client,
            _url(member_project),
            {"shot_ids": [shot.id], "tasks": [{"task_id": 999999}]},
        )

        assert response.status_code == HTTPStatus.BAD_REQUEST

    def test_a_shot_of_another_project_is_rejected(
        self, auth_client, member_project, shot_factory, task_factory
    ):
        foreign_shot = shot_factory()
        task = task_factory(project=member_project)

        response = _post_json(
            auth_client,
            _url(member_project),
            {"shot_ids": [foreign_shot.id], "tasks": [{"task_id": task.id}]},
        )

        assert response.status_code == HTTPStatus.BAD_REQUEST
        assert not ShotTask.objects.exists()

    def test_an_unknown_shot_is_rejected(
        self, auth_client, member_project, task_factory
    ):
        task = task_factory(project=member_project)

        response = _post_json(
            auth_client,
            _url(member_project),
            {"shot_ids": [999999], "tasks": [{"task_id": task.id}]},
        )

        assert response.status_code == HTTPStatus.BAD_REQUEST

    def test_a_type_of_another_company_is_rejected(
        self, auth_client, member_project, shot_factory, task_type_factory
    ):
        shot = shot_factory(project=member_project)

        response = _post_json(
            auth_client,
            _url(member_project),
            {
                "shot_ids": [shot.id],
                "tasks": [{"name": "Новая", "type_id": task_type_factory().id}],
            },
        )

        assert response.status_code == HTTPStatus.BAD_REQUEST
        assert not Task.objects.filter(project=member_project).exists()

    def test_a_status_of_another_company_is_rejected(
        self,
        auth_client,
        member_project,
        shot_factory,
        task_factory,
        task_status_factory,
    ):
        shot = shot_factory(project=member_project)
        task = task_factory(project=member_project)

        response = _post_json(
            auth_client,
            _url(member_project),
            {
                "shot_ids": [shot.id],
                "tasks": [{"task_id": task.id}],
                "status_id": task_status_factory().id,
            },
        )

        assert response.status_code == HTTPStatus.BAD_REQUEST
        assert not ShotTask.objects.exists()

    def test_without_a_default_status_a_status_is_required(
        self, auth_client, member_project, shot_factory, task_factory
    ):
        shot = shot_factory(project=member_project)
        task = task_factory(project=member_project)
        member_project.company.task_statuses.update(is_default=False)

        response = _post_json(
            auth_client,
            _url(member_project),
            {"shot_ids": [shot.id], "tasks": [{"task_id": task.id}]},
        )

        assert response.status_code == HTTPStatus.BAD_REQUEST
        assert "default" in response.content.decode()

    def test_an_assignee_must_be_a_project_member(
        self, auth_client, member_project, shot_factory, task_factory, user_factory
    ):
        shot = shot_factory(project=member_project)
        task = task_factory(project=member_project)

        response = _post_json(
            auth_client,
            _url(member_project),
            {
                "shot_ids": [shot.id],
                "tasks": [{"task_id": task.id}],
                "assignee_id": user_factory().id,
            },
        )

        assert response.status_code == HTTPStatus.BAD_REQUEST
        assert not ShotTask.objects.exists()

    def test_an_assignee_whose_role_cannot_work_on_tasks_is_rejected(
        self,
        auth_client,
        member_project,
        shot_factory,
        task_factory,
        user_factory,
        project_membership_factory,
    ):
        viewer = user_factory()
        project_membership_factory(user=viewer, project=member_project, role="client")
        shot = shot_factory(project=member_project)
        task = task_factory(project=member_project)

        response = _post_json(
            auth_client,
            _url(member_project),
            {
                "shot_ids": [shot.id],
                "tasks": [{"task_id": task.id}],
                "assignee_id": viewer.id,
            },
        )

        assert response.status_code == HTTPStatus.BAD_REQUEST
        assert not ShotTask.objects.exists()

    def test_empty_shot_ids_are_rejected(
        self, auth_client, member_project, task_factory
    ):
        task = task_factory(project=member_project)

        response = _post_json(
            auth_client,
            _url(member_project),
            {"shot_ids": [], "tasks": [{"task_id": task.id}]},
        )

        assert response.status_code == HTTPStatus.BAD_REQUEST

    def test_empty_tasks_are_rejected(self, auth_client, member_project, shot_factory):
        shot = shot_factory(project=member_project)

        response = _post_json(
            auth_client, _url(member_project), {"shot_ids": [shot.id], "tasks": []}
        )

        assert response.status_code == HTTPStatus.BAD_REQUEST

    def test_an_item_with_both_forms_is_rejected(
        self, auth_client, member_project, shot_factory, task_factory
    ):
        shot = shot_factory(project=member_project)
        task = task_factory(project=member_project)
        task_type = member_project.company.task_types.first()

        response = _post_json(
            auth_client,
            _url(member_project),
            {
                "shot_ids": [shot.id],
                "tasks": [
                    {"task_id": task.id, "name": "Новая", "type_id": task_type.id}
                ],
            },
        )

        assert response.status_code == HTTPStatus.BAD_REQUEST

    def test_an_item_with_neither_form_is_rejected(
        self, auth_client, member_project, shot_factory
    ):
        shot = shot_factory(project=member_project)

        response = _post_json(
            auth_client, _url(member_project), {"shot_ids": [shot.id], "tasks": [{}]}
        )

        assert response.status_code == HTTPStatus.BAD_REQUEST


class TestBulkAccess:
    def test_read_only_client_gets_a_403(
        self,
        auth_client,
        auth_user,
        project_factory,
        project_membership_factory,
        shot_factory,
        task_factory,
    ):
        project = project_factory()
        project_membership_factory(user=auth_user, project=project, role="client")
        shot = shot_factory(project=project)
        task = task_factory(project=project)

        response = _post_json(
            auth_client,
            _url(project),
            {"shot_ids": [shot.id], "tasks": [{"task_id": task.id}]},
        )

        assert response.status_code == HTTPStatus.FORBIDDEN
        assert not ShotTask.objects.exists()

    def test_non_member_gets_a_404(
        self,
        auth_client,
        project_factory,
        project_membership_factory,
        shot_factory,
        task_factory,
    ):
        project = project_factory()
        project_membership_factory(project=project)  # some other user
        shot = shot_factory(project=project)
        task = task_factory(project=project)

        response = _post_json(
            auth_client,
            _url(project),
            {"shot_ids": [shot.id], "tasks": [{"task_id": task.id}]},
        )

        assert response.status_code == HTTPStatus.NOT_FOUND

    def test_an_unknown_project_is_a_404(
        self, auth_client, member_project, task_factory
    ):
        task = task_factory(project=member_project)

        response = _post_json(
            auth_client,
            "/api/v1/projects/999999/shot-tasks/bulk/",
            {"shot_ids": [1], "tasks": [{"task_id": task.id}]},
        )

        assert response.status_code == HTTPStatus.NOT_FOUND

    def test_requires_authentication(self, client, member_project, task_factory):
        task = task_factory(project=member_project)

        response = _post_json(
            client,
            _url(member_project),
            {"shot_ids": [1], "tasks": [{"task_id": task.id}]},
        )

        assert response.status_code == HTTPStatus.UNAUTHORIZED
