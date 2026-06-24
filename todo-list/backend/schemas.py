from pydantic import BaseModel, EmailStr
from typing import Optional, List
from datetime import date, datetime


class UserCreate(BaseModel):
    email: EmailStr
    password: str


class UserResponse(BaseModel):
    id: int
    email: str
    created_at: datetime

    model_config = {"from_attributes": True}


class Token(BaseModel):
    access_token: str
    token_type: str


class CategoryCreate(BaseModel):
    name: str
    color: Optional[str] = "#3b82f6"


class CategoryUpdate(BaseModel):
    name: Optional[str] = None
    color: Optional[str] = None


class CategoryResponse(BaseModel):
    id: int
    name: str
    color: str
    created_at: datetime

    model_config = {"from_attributes": True}


class TodoCreate(BaseModel):
    title: str
    description: Optional[str] = None
    category_id: Optional[int] = None
    due_date: Optional[date] = None


class TodoUpdate(BaseModel):
    title: Optional[str] = None
    description: Optional[str] = None
    category_id: Optional[int] = None
    due_date: Optional[date] = None
    is_completed: Optional[bool] = None
    sort_order: Optional[int] = None


class TodoResponse(BaseModel):
    id: int
    title: str
    description: Optional[str]
    category_id: Optional[int]
    category: Optional[CategoryResponse]
    due_date: Optional[date]
    is_completed: bool
    sort_order: int
    created_at: datetime

    model_config = {"from_attributes": True}
